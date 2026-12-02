"""Acquire game bundles and resources from local Octo cache or official game CDN with MD5 checks."""
from __future__ import annotations

import hashlib
import shutil
import threading
import time
from pathlib import Path
from typing import Callable, Optional
from urllib.parse import quote

import requests

from .octo import OctoDatabase, OctoItem
from .steam import LocalOctoCacheIndex


class CancelledError(RuntimeError):
    """Raised when the user cancels an ongoing import job."""


class AssetDownloader:
    def __init__(
        self,
        db: OctoDatabase,
        cache_root: Path,
        local_index: Optional[LocalOctoCacheIndex] = None,
        cancel_event: Optional[threading.Event] = None,
        timeout: float = 45.0,
        on_bytes: Optional[Callable[[int], None]] = None,
    ) -> None:
        self.db = db
        self.cache_root = cache_root
        self.bundles_dir = cache_root / "bundles"
        self.resources_dir = cache_root / "resources"
        self.bundles_dir.mkdir(parents=True, exist_ok=True)
        self.resources_dir.mkdir(parents=True, exist_ok=True)
        self.local_index = local_index
        self.cancel_event = cancel_event or threading.Event()
        self.timeout = timeout
        self.on_bytes = on_bytes
        self._tls = threading.local()
        self._lock = threading.Lock()
        self.stats = {"cache_hit": 0, "local_game_hit": 0, "cdn_downloaded": 0, "bytes_downloaded": 0}

    def _session(self) -> requests.Session:
        sess = getattr(self._tls, "session", None)
        if sess is None:
            sess = requests.Session()
            sess.headers["User-Agent"] = "HoloPetImporter/1.0"
            self._tls.session = sess
        return sess

    def _check_cancel(self) -> None:
        if self.cancel_event.is_set():
            raise CancelledError("用户已取消操作")

    def _url_for(self, item: OctoItem) -> str:
        encoded = quote(item.object_name, safe="")
        return self.db.url_format.replace("{o}", encoded).replace("{objectName}", encoded)

    @staticmethod
    def _matches(path: Path, item: OctoItem) -> bool:
        if not path.is_file():
            return False
        if item.size and path.stat().st_size != item.size:
            return False
        if item.md5:
            digest = hashlib.md5(path.read_bytes()).hexdigest()
            if digest.lower() != item.md5.lower():
                return False
        return True

    def acquire(self, item: OctoItem, kind: str = "asset") -> Path:
        """Return path to raw (still obfuscated) verified asset/resource file."""
        self._check_cancel()
        target_dir = self.bundles_dir if kind == "asset" else self.resources_dir
        target = target_dir / item.object_name

        if self._matches(target, item):
            with self._lock:
                self.stats["cache_hit"] += 1
            return target

        if self.local_index is not None:
            local_cand = self.local_index.find_candidate(item, kind)
            if local_cand and self._matches(local_cand, item):
                tmp = target.with_name(f"{target.name}.{threading.get_ident()}.part")
                shutil.copy2(local_cand, tmp)
                tmp.replace(target)
                with self._lock:
                    self.stats["local_game_hit"] += 1
                return target

        url = self._url_for(item)
        last_err: Optional[Exception] = None
        for attempt in range(4):
            self._check_cancel()
            try:
                resp = self._session().get(url, timeout=self.timeout, stream=True)
                if resp.status_code in (401, 403, 404):
                    hint = ""
                    if "review-game-hololive-dreams.com" in url:
                        hint = "（当前使用的是游戏内置初版 review 清单，请改选游戏根目录下的 octo\\pdb\\...\\octocacheevai）"
                    raise RuntimeError(f"HTTP {resp.status_code} 拒绝访问：{item.name} ({url}){hint}")
                resp.raise_for_status()
                chunks = []
                hasher = hashlib.md5()
                total_len = 0
                for chunk in resp.iter_content(chunk_size=65536):
                    self._check_cancel()
                    if chunk:
                        chunks.append(chunk)
                        hasher.update(chunk)
                        total_len += len(chunk)
                        if self.on_bytes:
                            self.on_bytes(len(chunk))
                data = b"".join(chunks)
                if item.size and total_len != item.size:
                    raise ValueError(f"文件大小不匹配 ({item.name}): 期望 {item.size}, 实际 {total_len}")
                if item.md5 and hasher.hexdigest().lower() != item.md5.lower():
                    raise ValueError(f"MD5 校验失败 ({item.name}): 期望 {item.md5}, 实际 {hasher.hexdigest()}")
                tmp = target.with_name(f"{target.name}.{threading.get_ident()}.part")
                tmp.write_bytes(data)
                tmp.replace(target)
                with self._lock:
                    self.stats["cdn_downloaded"] += 1
                    self.stats["bytes_downloaded"] += total_len
                return target
            except CancelledError:
                raise
            except RuntimeError:
                # Non-retryable client error (401/403/404)
                raise
            except Exception as exc:
                last_err = exc
                if attempt < 3:
                    time.sleep(0.5 * (attempt + 1))

        raise RuntimeError(f"下载失败 {item.name} ({url}): {last_err}")

    def read_bytes(self, item: OctoItem, kind: str = "asset") -> bytes:
        return self.acquire(item, kind=kind).read_bytes()
