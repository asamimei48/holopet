"""Auto-detect hololive Dreams Steam installation, latest octocacheevai, and local Octo cache."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import Dict, List, Optional

from .octo import OctoItem, load_octo_database, peek_octo_revision

HOLODORI_APP_ID = "4282500"
GAME_DIR_CANDIDATES = ("hololiveDreams", "hololive Dreams", "hololive-Dreams")
DATA_DIR_CANDIDATES = ("hololive-Dreams_Data", "hololive Dreams_Data", "hololiveDreams_Data")
OCTOCACHE_FILENAME = "octocacheevai"


@dataclass(frozen=True)
class GameDetectionResult:
    found: bool
    game_dir: Optional[Path] = None
    octocache_path: Optional[Path] = None
    revision_id: int = 0
    source: str = ""
    message: str = ""
    warning: str = ""


def _is_game_root(folder: Path) -> bool:
    """Return True only for the actual game root directory, not hololive-Dreams_Data/."""
    if not folder.is_dir():
        return False
    if any((folder / d).is_dir() for d in DATA_DIR_CANDIDATES):
        return True
    if (folder / "octo" / "pdb").is_dir() or (folder / "octo" / "v1").is_dir() or (folder / "octo" / "v2").is_dir():
        return True
    if (folder / "hololive-Dreams.exe").is_file():
        return True
    return False


def _reg_query_value(hive, subkey: str, value_name: str) -> Optional[str]:
    try:
        import winreg
        with winreg.OpenKey(hive, subkey) as key:
            value, _ = winreg.QueryValueEx(key, value_name)
            return str(value).strip() if value else None
    except OSError:
        return None


def _detect_from_uninstall_registry() -> Optional[Path]:
    try:
        import winreg
    except ImportError:
        return None
    for subkey in (
        rf"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Steam App {HOLODORI_APP_ID}",
        rf"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\Steam App {HOLODORI_APP_ID}",
    ):
        val = _reg_query_value(winreg.HKEY_LOCAL_MACHINE, subkey, "InstallLocation")
        if val:
            p = Path(val)
            if p.is_dir():
                return p
    return None


def _detect_steam_libraries() -> List[Path]:
    libraries: List[Path] = []
    try:
        import winreg
        steam_path = _reg_query_value(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath")
        if not steam_path:
            steam_path = _reg_query_value(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath")
        if steam_path:
            root = Path(steam_path)
            if root.is_dir():
                libraries.append(root)
            vdf = root / "steamapps" / "libraryfolders.vdf"
            if vdf.is_file():
                text = vdf.read_text("utf-8", errors="ignore")
                for match in re.finditer(r'"path"\s+"([^"]+)"', text):
                    candidate = Path(match.group(1).replace("\\\\", "\\"))
                    if candidate.is_dir() and candidate not in libraries:
                        libraries.append(candidate)
    except Exception:
        pass
    return libraries


def resolve_game_root(selected: Path, octocache: Optional[Path] = None) -> Path:
    """Climb up from a selected subfolder or octocacheevai file to find the true game root."""
    probe_list: List[Path] = []
    start = selected if selected.is_dir() else selected.parent
    probe_list.append(start)
    probe_list.extend(list(start.parents)[:5])
    if octocache is not None:
        probe_list.append(octocache.parent)
        probe_list.extend(list(octocache.parent.parents)[:5])

    for cand in probe_list:
        if _is_game_root(cand):
            return cand
    return start


def find_best_octocache(path: Path) -> Optional[Path]:
    """Locate the highest-revision octocacheevai (preferring live production CDN over review CDN)."""
    candidates: List[Path] = []
    if path.is_file() and path.name == OCTOCACHE_FILENAME:
        candidates.append(path)

    # Always resolve upward to the true game root so picking hololive-Dreams_Data or
    # its shipped rev.22 octocacheevai still discovers the updated octo/pdb/** manifest!
    game_root = resolve_game_root(path, path if path.is_file() else None)
    search_roots = [game_root]
    if path.is_dir() and path.resolve() != game_root.resolve():
        search_roots.append(path)

    for root in search_roots:
        if not root.is_dir():
            continue
        direct = root / OCTOCACHE_FILENAME
        if direct.is_file():
            candidates.append(direct)
        octo_pdb = root / "octo" / "pdb"
        if octo_pdb.is_dir():
            candidates.extend(p for p in octo_pdb.rglob(OCTOCACHE_FILENAME) if p.is_file())
        for data_name in DATA_DIR_CANDIDATES:
            for rel in (Path(data_name) / "Octo" / OCTOCACHE_FILENAME, Path(data_name) / OCTOCACHE_FILENAME):
                cand = root / rel
                if cand.is_file():
                    candidates.append(cand)

    if not candidates and path.is_dir():
        for p in path.rglob(OCTOCACHE_FILENAME):
            if p.is_file() and len(p.relative_to(path).parts) <= 5:
                candidates.append(p)

    best_path: Optional[Path] = None
    best_score = (-1, -1)
    seen = set()
    for cand in candidates:
        resolved = cand.resolve()
        if resolved in seen:
            continue
        seen.add(resolved)
        try:
            db = load_octo_database(resolved)
            is_prod = 0 if "review-game-hololive-dreams.com" in db.url_format else 1
            score = (is_prod, db.revision_id)
            if score > best_score:
                best_score = score
                best_path = resolved
        except Exception:
            continue
    return best_path


def _check_manifest_warning(octo_path: Path) -> str:
    try:
        db = load_octo_database(octo_path)
        if "review-game-hololive-dreams.com" in db.url_format:
            return (
                f"当前清单（rev.{db.revision_id}）是游戏安装包内置的初版清单，指向已关闭的 review 测试服务器"
                "（下载会报 403 Forbidden）。请先启动一次《hololive Dreams》进入标题界面让游戏生成 "
                "octo\\pdb\\...\\octocacheevai，然后再重新选择游戏根目录。"
            )
    except Exception:
        pass
    return ""


def validate_game_path(path: str | Path) -> GameDetectionResult:
    target = Path(path)
    if not target.exists():
        return GameDetectionResult(False, message=f"路径不存在：{target}")
    octo_path = find_best_octocache(target)
    if not octo_path:
        return GameDetectionResult(False, message=f"未在该路径下找到有效的 {OCTOCACHE_FILENAME}：{target}")
    rev = peek_octo_revision(octo_path)
    game_root = resolve_game_root(target, octo_path)
    warning = _check_manifest_warning(octo_path)
    msg = f"已识别游戏目录（清单版本 rev.{rev}）"
    if target.is_file() and octo_path.resolve() != target.resolve():
        msg += "，已自动切换到同游戏目录下更新的运行清单"
    return GameDetectionResult(
        found=True,
        game_dir=game_root,
        octocache_path=octo_path,
        revision_id=rev,
        source="manual",
        message=msg,
        warning=warning,
    )


def auto_detect_steam_game() -> GameDetectionResult:
    """Attempt to auto-detect Steam installation of hololive Dreams."""
    reg_path = _detect_from_uninstall_registry()
    if reg_path:
        octo = find_best_octocache(reg_path)
        if octo:
            rev = peek_octo_revision(octo)
            return GameDetectionResult(
                found=True,
                game_dir=reg_path,
                octocache_path=octo,
                revision_id=rev,
                source="steam-registry",
                message=f"已通过 Steam 注册表自动发现（rev.{rev}）",
                warning=_check_manifest_warning(octo),
            )

    for lib in _detect_steam_libraries():
        acf = lib / "steamapps" / f"appmanifest_{HOLODORI_APP_ID}.acf"
        if acf.is_file():
            m = re.search(r'"installdir"\s+"([^"]+)"', acf.read_text("utf-8", errors="ignore"))
            if m:
                cand = lib / "steamapps" / "common" / m.group(1)
                octo = find_best_octocache(cand)
                if octo:
                    rev = peek_octo_revision(octo)
                    return GameDetectionResult(
                        found=True,
                        game_dir=cand,
                        octocache_path=octo,
                        revision_id=rev,
                        source="steam-library",
                        message=f"已通过 Steam 游戏库自动发现（rev.{rev}）",
                        warning=_check_manifest_warning(octo),
                    )
        for name in GAME_DIR_CANDIDATES:
            cand = lib / "steamapps" / "common" / name
            octo = find_best_octocache(cand)
            if octo:
                rev = peek_octo_revision(octo)
                return GameDetectionResult(
                    found=True,
                    game_dir=cand,
                    octocache_path=octo,
                    revision_id=rev,
                    source="steam-library",
                    message=f"已通过 Steam 常见路径自动发现（rev.{rev}）",
                    warning=_check_manifest_warning(octo),
                )

    for drive in ("C", "D", "E", "F", "G", "H"):
        for name in GAME_DIR_CANDIDATES:
            for pattern in (
                rf"{drive}:\Program Files (x86)\Steam\steamapps\common\{name}",
                rf"{drive}:\Program Files\Steam\steamapps\common\{name}",
                rf"{drive}:\SteamLibrary\steamapps\common\{name}",
                rf"{drive}:\Steam\steamapps\common\{name}",
                rf"{drive}:\Games\Steam\steamapps\common\{name}",
            ):
                cand = Path(pattern)
                if cand.is_dir():
                    octo = find_best_octocache(cand)
                    if octo:
                        rev = peek_octo_revision(octo)
                        return GameDetectionResult(
                            found=True,
                            game_dir=cand,
                            octocache_path=octo,
                            revision_id=rev,
                            source="default-path",
                            message=f"已在默认路径自动发现（rev.{rev}）",
                            warning=_check_manifest_warning(octo),
                        )

    return GameDetectionResult(
        found=False,
        message="未自动检测到 Steam 版《hololive Dreams》，请手动选择游戏目录或 octocacheevai 文件。",
    )


class LocalOctoCacheIndex:
    """Fast lookup index over local game octo/v1, octo/v2, and shipped Data/Octo caches."""

    def __init__(self, game_dir: Optional[Path]) -> None:
        self.by_filename: Dict[str, Path] = {}
        if not game_dir or not game_dir.is_dir():
            return
        roots = [game_dir / "octo" / "v2", game_dir / "octo" / "v1"]
        for data_name in DATA_DIR_CANDIDATES:
            roots.append(game_dir / data_name / "Octo")
        for root in roots:
            if not root.is_dir():
                continue
            for file in root.rglob("*"):
                if file.is_file() and file.name != OCTOCACHE_FILENAME:
                    key = file.name.lower()
                    if key not in self.by_filename:
                        self.by_filename[key] = file

    def find_candidate(self, item: OctoItem, kind: str) -> Optional[Path]:
        if item.md5:
            hit = self.by_filename.get(item.md5.lower())
            if hit:
                return hit
        prefix = "A" if kind == "asset" else "R"
        hex_id = f"{prefix}{item.id}".encode("ascii").hex()
        if kind == "resource":
            suffix = Path(item.name).suffix.lower()
            if suffix:
                hit = self.by_filename.get(f"{hex_id}{suffix}")
                if hit:
                    return hit
        return self.by_filename.get(hex_id)
