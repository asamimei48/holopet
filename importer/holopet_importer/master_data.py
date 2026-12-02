"""Manage hololive Dreams master data tables (built-in snapshot, local folder, or GitHub online update)."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Callable, Dict, List, Optional
import requests

DEFAULT_RAW_BASE = "https://raw.githubusercontent.com/HolodoriDB/holodori-db-jpn-diff/main"
GITHUB_COMMIT_API = "https://api.github.com/repos/HolodoriDB/holodori-db-jpn-diff/commits/main"

REQUIRED_TABLES = (
    "Character",
    "LangCharacter_Jpn",
    "CharacterVoice",
    "CharacterVoiceCategory",
    "LangCharacterVoice_Jpn",
    "LangCharacterVoiceCategory_Jpn",
    "LiveDialogueVoice",
    "LangLiveDialogueVoice_Jpn",
    "SystemVoice",
    "CharacterMotion",
    "Costume",
    "LangCostume_Jpn",
)


def bundled_master_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS) / "data" / "master"
    return Path(__file__).resolve().parents[1] / "data" / "master"


@dataclass
class MasterData:
    source_dir: Path
    source_label: str
    updated_at: str
    commit: str
    tables: Dict[str, List[dict]]

    def rows(self, table_name: str) -> List[dict]:
        return [row["data"] for row in self.tables.get(table_name, []) if isinstance(row, dict) and "data" in row]


def _read_meta(folder: Path) -> tuple[str, str]:
    for name in ("meta.json", "SOURCE.json"):
        p = folder / name
        if p.is_file():
            try:
                data = json.loads(p.read_text("utf-8"))
                return (
                    str(data.get("updated_at") or data.get("download_date") or ""),
                    str(data.get("commit") or "")[:12],
                )
            except Exception:
                pass
    return "", ""


def is_valid_master_dir(folder: Path) -> bool:
    return folder.is_dir() and all((folder / f"{name}.json").is_file() for name in REQUIRED_TABLES)


def load_master_data(preferred_dir: Optional[Path] = None, cache_dir: Optional[Path] = None) -> MasterData:
    candidates: List[tuple[Path, str]] = []
    if preferred_dir:
        candidates.append((preferred_dir, f"本地目录 ({preferred_dir})"))
    if cache_dir:
        candidates.append((cache_dir, "在线更新缓存"))
    candidates.append((bundled_master_dir(), "内置快照"))

    chosen: Optional[tuple[Path, str]] = None
    for folder, label in candidates:
        if is_valid_master_dir(folder):
            chosen = (folder, label)
            break
    if chosen is None:
        raise FileNotFoundError("未找到完整的主数据表（缺少 Character.json 等必要表）")

    folder, label = chosen
    tables: Dict[str, List[dict]] = {}
    for name in REQUIRED_TABLES:
        tables[name] = json.loads((folder / f"{name}.json").read_text("utf-8"))
    updated_at, commit = _read_meta(folder)
    return MasterData(
        source_dir=folder,
        source_label=label,
        updated_at=updated_at,
        commit=commit,
        tables=tables,
    )


def update_master_from_remote(
    target_dir: Path,
    raw_base_url: str = DEFAULT_RAW_BASE,
    timeout: float = 30.0,
    on_progress: Optional[Callable[[int, int, str], None]] = None,
) -> MasterData:
    """Download all required master tables from GitHub (or mirror) atomically."""
    base = raw_base_url.rstrip("/")
    target_dir.mkdir(parents=True, exist_ok=True)
    staging = target_dir / "_staging"
    staging.mkdir(parents=True, exist_ok=True)

    session = requests.Session()
    session.headers["User-Agent"] = "HoloPetImporter/1.0"

    total = len(REQUIRED_TABLES)
    for idx, table in enumerate(REQUIRED_TABLES, start=1):
        if on_progress:
            on_progress(idx - 1, total, f"正在下载主数据：{table}.json ({idx}/{total})")
        url = f"{base}/{table}.json"
        resp = session.get(url, timeout=timeout)
        resp.raise_for_status()
        parsed = resp.json()
        if not isinstance(parsed, list):
            raise ValueError(f"主数据格式无效：{table}.json")
        (staging / f"{table}.json").write_bytes(resp.content)

    commit = ""
    if base == DEFAULT_RAW_BASE:
        try:
            r = session.get(GITHUB_COMMIT_API, timeout=10.0)
            if r.ok:
                commit = str(r.json().get("sha", ""))[:12]
        except Exception:
            pass

    for table in REQUIRED_TABLES:
        src = staging / f"{table}.json"
        dst = target_dir / f"{table}.json"
        src.replace(dst)
    try:
        staging.rmdir()
    except OSError:
        pass

    meta = {
        "source": base,
        "commit": commit,
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    }
    (target_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if on_progress:
        on_progress(total, total, "主数据更新完成")
    return load_master_data(cache_dir=target_dir)
