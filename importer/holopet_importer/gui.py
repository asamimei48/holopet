"""PySide6 desktop GUI for the standalone HoloPet Character Importer."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import threading
from typing import List, Optional

from PySide6.QtCore import Qt, QThread, Signal
from PySide6.QtGui import QColor, QIcon, QPainter, QPalette, QPixmap
from PySide6.QtWidgets import (
    QAbstractItemView,
    QApplication,
    QComboBox,
    QFileDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QHeaderView,
    QInputDialog,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QProgressBar,
    QPushButton,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from .character_importer import (
    CharacterCatalogItem,
    cache_size_bytes,
    clear_download_cache,
    discover_catalog,
    ensure_shared_motions,
    import_character,
    uninstall_character,
)
from .downloader import AssetDownloader, CancelledError
from .master_data import (
    DEFAULT_RAW_BASE,
    MasterData,
    is_valid_master_dir,
    load_master_data,
    update_master_from_remote,
)
from .octo import OctoDatabase, load_octo_database
from .steam import LocalOctoCacheIndex, auto_detect_steam_game, validate_game_path

# Authentic hololive Dreams non-character default blue palette (same as theme/00000):
#   color1: #5FDCF0 (SelectedFrame/Base & VoiceTab/Base light cyan)
#   color2: #2F97FF (SelectedFrame/Outline mid blue)
#   color3: #3BADFF (ThumbnailRoot/Wave sky blue)
#   color4: #28C3FF (CancelButton/Outline, WaveBase header, Scrollbar handle accent)
#   color5: #00B2FF (WearingBase badge blue)
#   body:   #62628E (game UI body slate), #292727 (dark text), #FFFFFF (surface)
STYLESHEET = """
QMainWindow, QWidget {
    background-color: #F4FAFF;
    color: #292727;
    font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif;
    font-size: 13px;
}
QFrame#Card {
    background-color: #FFFFFF;
    border: 1.5px solid #CBEFFF;
    border-radius: 14px;
}
QLabel#HeaderTitle {
    font-size: 19px;
    font-weight: 700;
    color: #2F97FF;
}
QLabel#HeaderSub {
    font-size: 12px;
    color: #62628E;
}
QLabel#SectionLabel {
    font-weight: 700;
    color: #62628E;
}
QLineEdit, QComboBox {
    background-color: #FFFFFF;
    border: 1.5px solid #B8E8FF;
    border-radius: 8px;
    padding: 5px 10px;
    min-height: 20px;
    color: #292727;
}
QLineEdit:focus, QComboBox:focus {
    border-color: #28C3FF;
}
QComboBox QAbstractItemView {
    background-color: #FFFFFF;
    border: 1.5px solid #28C3FF;
    selection-background-color: #E3F7FF;
    selection-color: #2F97FF;
}
QPushButton {
    background-color: #FFFFFF;
    border: 1.5px solid #28C3FF;
    color: #2F97FF;
    font-weight: 700;
    border-radius: 10px;
    padding: 6px 14px;
}
QPushButton:hover {
    background-color: #E8F9FF;
    border-color: #00B2FF;
}
QPushButton:pressed {
    background-color: #D6F3FF;
    border-color: #2F97FF;
}
QPushButton:disabled {
    border-color: #CFE3EE;
    color: #9AA5B8;
    background-color: #F7FBFE;
}
QPushButton#PrimaryButton {
    background-color: #28C3FF;
    border: 1.5px solid #28C3FF;
    color: #FFFFFF;
    padding: 8px 22px;
    font-size: 13.5px;
    border-radius: 12px;
}
QPushButton#PrimaryButton:hover {
    background-color: #00B2FF;
    border-color: #00B2FF;
}
QPushButton#PrimaryButton:pressed {
    background-color: #2F97FF;
    border-color: #2F97FF;
}
QPushButton#PrimaryButton:disabled {
    background-color: #A8E4FF;
    border-color: #A8E4FF;
    color: #FFFFFF;
}
QPushButton#DangerButton {
    border-color: #EE6B7E;
    color: #D13D52;
}
QPushButton#DangerButton:hover {
    background-color: #FFF0F2;
}
QTableWidget {
    background-color: #FFFFFF;
    alternate-background-color: #F7FCFF;
    border: 1.5px solid #CBEFFF;
    border-radius: 12px;
    gridline-color: transparent;
    selection-background-color: #DEF4FF;
    selection-color: #292727;
    outline: 0;
}
QTableWidget::item {
    border: none;
    border-bottom: 1px solid #ECF7FE;
    border-radius: 0px;
    padding: 4px 8px;
    outline: none;
}
QTableWidget::item:hover {
    background-color: #EEF9FF;
}
QTableWidget::item:selected,
QTableWidget::item:selected:active,
QTableWidget::item:selected:!active {
    background-color: #DEF4FF;
    color: #292727;
    border: none;
    border-bottom: 1px solid #BFEAFF;
    border-radius: 0px;
    outline: none;
}
QTableWidget::indicator:checked {
    background-color: #28C3FF;
    border: 1.5px solid #2F97FF;
    border-radius: 4px;
}
QTableWidget::indicator:unchecked {
    background-color: #FFFFFF;
    border: 1.5px solid #9CDFFF;
    border-radius: 4px;
}
QHeaderView::section {
    background-color: #EBF9FF;
    color: #62628E;
    font-weight: 700;
    padding: 7px 8px;
    border: none;
    border-bottom: 1.5px solid #5FDCF0;
}
QProgressBar {
    border: 1.5px solid #5FDCF0;
    border-radius: 8px;
    background-color: #ECF9FF;
    text-align: center;
    height: 20px;
    color: #292727;
    font-weight: 700;
}
QProgressBar::chunk {
    background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #5FDCF0, stop:0.5 #28C3FF, stop:1 #2F97FF);
    border-radius: 6px;
}
QScrollBar:vertical {
    background: #FFFFFF;
    width: 10px;
    margin: 2px;
    border-radius: 5px;
}
QScrollBar::handle:vertical {
    background: #28C3FF;
    min-height: 24px;
    border-radius: 5px;
}
QScrollBar::handle:vertical:hover {
    background: #2F97FF;
}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {
    height: 0px;
}
QPlainTextEdit {
    background-color: #FAFDFF;
    border: 1.5px solid #CBEFFF;
    border-radius: 10px;
    font-family: "Consolas", "Cascadia Mono", monospace;
    font-size: 12px;
    color: #62628E;
}
"""


def _format_bytes(size: int) -> str:
    if size < 1024:
        return f"{size} B"
    for unit in ("KB", "MB", "GB"):
        size /= 1024.0
        if size < 1024.0 or unit == "GB":
            return f"{size:.1f} {unit}"
    return f"{size:.1f} GB"


def _make_swatch_icon(hex_color: str) -> QIcon:
    pix = QPixmap(14, 14)
    pix.fill(Qt.GlobalColor.transparent)
    painter = QPainter(pix)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.setBrush(QColor(hex_color))
    painter.setPen(QColor("#D0DCE6"))
    painter.drawRoundedRect(1, 1, 12, 12, 4, 4)
    painter.end()
    return QIcon(pix)


def default_holopet_root() -> Path:
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        for cand in (exe_dir, exe_dir.parent, exe_dir.parent.parent):
            if (cand / "theme" / "00000" / "theme.json").is_file():
                return cand
        return exe_dir
    here = Path(__file__).resolve().parents[1]
    for cand in (here.parent, here):
        if (cand / "theme" / "00000" / "theme.json").is_file():
            return cand
    return here.parent


class MasterUpdateWorker(QThread):
    progress = Signal(int, int, str)
    finished_ok = Signal(object)
    failed = Signal(str)

    def __init__(self, target_dir: Path, raw_base_url: str) -> None:
        super().__init__()
        self.target_dir = target_dir
        self.raw_base_url = raw_base_url

    def run(self) -> None:
        try:
            master = update_master_from_remote(
                self.target_dir,
                raw_base_url=self.raw_base_url,
                on_progress=lambda cur, tot, msg: self.progress.emit(cur, tot, msg),
            )
            self.finished_ok.emit(master)
        except Exception as exc:
            self.failed.emit(str(exc))


class BatchImportWorker(QThread):
    log_line = Signal(str)
    progress = Signal(int, int, str)
    sub_progress = Signal(int, int, str, int)
    finished_all = Signal(int, int, bool, dict, list)

    def __init__(
        self,
        cids: List[str],
        holopet_root: Path,
        game_dir: Optional[Path],
        octo_db: OctoDatabase,
        master: MasterData,
        cache_root: Path,
    ) -> None:
        super().__init__()
        self.cids = list(cids)
        self.holopet_root = holopet_root
        self.game_dir = game_dir
        self.octo_db = octo_db
        self.master = master
        self.cache_root = cache_root
        self.cancel_event = threading.Event()

    def request_cancel(self) -> None:
        self.cancel_event.set()

    def run(self) -> None:
        succeeded = 0
        failed = 0
        cancelled = False
        unfinished_cids: List[str] = list(self.cids)
        stats = {"cache_hit": 0, "local_game_hit": 0, "cdn_downloaded": 0, "bytes_downloaded": 0}
        bytes_lock = threading.Lock()
        live_bytes = 0
        last_sub = [0, 1, "准备中..."]

        def _on_bytes(delta: int) -> None:
            nonlocal live_bytes
            with bytes_lock:
                live_bytes += delta
                cur_b = live_bytes
                c, t, msg = last_sub
            self.sub_progress.emit(c, t, msg, cur_b)

        def _on_sub(cur: int, tot: int, msg: str) -> None:
            with bytes_lock:
                last_sub[0], last_sub[1], last_sub[2] = cur, tot, msg
                cur_b = live_bytes
            self.sub_progress.emit(cur, tot, msg, cur_b)

        downloader: Optional[AssetDownloader] = None
        try:
            self.log_line.emit("正在建立本地游戏缓存索引...")
            _on_sub(0, 1, "扫描本地游戏缓存...")
            local_index = LocalOctoCacheIndex(self.game_dir)
            self.log_line.emit(f"本地游戏缓存索引就绪：{len(local_index.by_filename)} 个文件可本地复用。")
            downloader = AssetDownloader(
                db=self.octo_db,
                cache_root=self.cache_root,
                local_index=local_index,
                cancel_event=self.cancel_event,
                on_bytes=_on_bytes,
            )

            self.progress.emit(0, len(self.cids), "准备通用动作库...")
            shared_motions = ensure_shared_motions(
                octo_db=self.octo_db,
                downloader=downloader,
                cache_root=self.cache_root,
                cancel_event=self.cancel_event,
                on_status=lambda msg: self.log_line.emit(msg),
                on_sub_progress=_on_sub,
            )
            self.log_line.emit(f"通用动作库已就绪：{len(shared_motions)} 个可用动作。")

            total = len(self.cids)
            unfinished_cids = []
            for idx, cid in enumerate(self.cids, start=1):
                if self.cancel_event.is_set():
                    cancelled = True
                    unfinished_cids.extend(self.cids[idx - 1:])
                    break
                self.progress.emit(idx - 1, total, f"正在导入角色 {cid} ({idx}/{total})...")
                try:
                    report = import_character(
                        cid=cid,
                        holopet_root=self.holopet_root,
                        octo_db=self.octo_db,
                        master=self.master,
                        downloader=downloader,
                        cache_root=self.cache_root,
                        shared_motions=shared_motions,
                        cancel_event=self.cancel_event,
                        on_log=lambda msg: self.log_line.emit(msg),
                        on_sub_progress=_on_sub,
                    )
                    if report.get("warnings"):
                        for w in report["warnings"][:5]:
                            self.log_line.emit(f"  [提示] {w}")
                        if len(report["warnings"]) > 5:
                            self.log_line.emit(f"  [提示] 另有 {len(report['warnings']) - 5} 条次要提示")
                    succeeded += 1
                except CancelledError:
                    cancelled = True
                    unfinished_cids.extend(self.cids[idx - 1:])
                    self.log_line.emit("任务已取消（已下载的缓存已保留，可点「重试未完成」续传）。")
                    break
                except Exception as exc:
                    failed += 1
                    unfinished_cids.append(cid)
                    self.log_line.emit(f"[错误] 角色 {cid} 导入失败：{exc}")
                self.progress.emit(idx, total, f"已完成 {idx}/{total}")
            stats = dict(downloader.stats)
        except CancelledError:
            cancelled = True
            self.log_line.emit("任务已取消（已下载的缓存已保留，可点「重试未完成」续传）。")
        except Exception as exc:
            failed += 1
            self.log_line.emit(f"[错误] 导入流程中止：{exc}")
            if downloader is not None:
                stats = dict(downloader.stats)

        self.finished_all.emit(succeeded, failed, cancelled, stats, unfinished_cids)


class ImporterMainWindow(QMainWindow):
    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("HoloPet 独立角色导入工具")
        self.resize(1020, 740)

        self.holopet_root = default_holopet_root()
        self.cache_root = self.holopet_root / "importer_cache"
        self.settings_path = self.cache_root / "settings.json"

        self.game_dir: Optional[Path] = None
        self.octocache_path: Optional[Path] = None
        self.octo_db: Optional[OctoDatabase] = None
        self.master_data: Optional[MasterData] = None
        self.custom_master_dir: Optional[Path] = None
        self.master_raw_url: str = DEFAULT_RAW_BASE
        self.catalog: List[CharacterCatalogItem] = []
        self.retry_cids: List[str] = []
        self.import_worker: Optional[BatchImportWorker] = None
        self.master_worker: Optional[MasterUpdateWorker] = None

        self._load_settings()
        self._apply_window_icon()
        self._build_ui()
        self._load_initial_master()
        self._initial_game_detect()
        self._refresh_cache_label()

    def _apply_window_icon(self) -> None:
        icon_file = self.holopet_root / "theme" / "00000" / "assets" / "ui_999_ico_talent.png"
        if not icon_file.is_file():
            return
        src = QPixmap(str(icon_file))
        if src.isNull():
            return
        tinted = QPixmap(src.size())
        tinted.fill(Qt.GlobalColor.transparent)
        painter = QPainter(tinted)
        painter.drawPixmap(0, 0, src)
        painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceIn)
        painter.fillRect(tinted.rect(), QColor("#28C3FF"))
        painter.end()
        self.setWindowIcon(QIcon(tinted))

    def _load_settings(self) -> None:
        if self.settings_path.is_file():
            try:
                cfg = json.loads(self.settings_path.read_text("utf-8"))
                if cfg.get("holopet_root") and Path(cfg["holopet_root"]).is_dir():
                    self.holopet_root = Path(cfg["holopet_root"])
                    self.cache_root = self.holopet_root / "importer_cache"
                if cfg.get("game_dir") and Path(cfg["game_dir"]).exists():
                    self.game_dir = Path(cfg["game_dir"])
                if cfg.get("master_raw_url"):
                    self.master_raw_url = str(cfg["master_raw_url"])
                if cfg.get("custom_master_dir") and Path(cfg["custom_master_dir"]).is_dir():
                    self.custom_master_dir = Path(cfg["custom_master_dir"])
            except Exception:
                pass

    def _save_settings(self) -> None:
        try:
            self.cache_root.mkdir(parents=True, exist_ok=True)
            data = {
                "holopet_root": str(self.holopet_root),
                "game_dir": str(self.game_dir) if self.game_dir else "",
                "master_raw_url": self.master_raw_url,
                "custom_master_dir": str(self.custom_master_dir) if self.custom_master_dir else "",
            }
            self.settings_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        except Exception:
            pass

    def _build_ui(self) -> None:
        central = QWidget()
        self.setCentralWidget(central)
        root_layout = QVBoxLayout(central)
        root_layout.setContentsMargins(16, 14, 16, 14)
        root_layout.setSpacing(10)

        # Header
        header_row = QHBoxLayout()
        title_box = QVBoxLayout()
        title = QLabel("HoloPet 独立角色导入工具")
        title.setObjectName("HeaderTitle")
        subtitle = QLabel("读取本地《hololive Dreams》最新清单，复用本地缓存并按需直连官方 CDN 提取模型、语音与主题（严格保留 custom 用户数据）")
        subtitle.setObjectName("HeaderSub")
        title_box.addWidget(title)
        title_box.addWidget(subtitle)
        header_row.addLayout(title_box, 1)
        root_layout.addLayout(header_row)

        # Config card
        cfg_card = QFrame()
        cfg_card.setObjectName("Card")
        grid = QGridLayout(cfg_card)
        grid.setContentsMargins(14, 12, 14, 12)
        grid.setHorizontalSpacing(8)
        grid.setVerticalSpacing(8)

        # Row 0: HoloPet root
        lbl_pet = QLabel("HoloPet 目录")
        lbl_pet.setObjectName("SectionLabel")
        self.pet_path_edit = QLineEdit(str(self.holopet_root))
        self.pet_path_edit.setReadOnly(True)
        btn_pet = QPushButton("选择目录...")
        btn_pet.clicked.connect(self._pick_holopet_dir)
        grid.addWidget(lbl_pet, 0, 0)
        grid.addWidget(self.pet_path_edit, 0, 1, 1, 2)
        grid.addWidget(btn_pet, 0, 3)

        # Row 1: Game dir / octocache
        lbl_game = QLabel("游戏目录")
        lbl_game.setObjectName("SectionLabel")
        self.game_path_edit = QLineEdit("")
        self.game_path_edit.setPlaceholderText("自动探测 Steam 版 hololive Dreams，或手动选择游戏目录 / octocacheevai")
        self.game_path_edit.setReadOnly(True)
        btn_steam = QPushButton("自动探测 Steam")
        btn_steam.clicked.connect(self._run_steam_detect)
        btn_game = QPushButton("选择游戏目录...")
        btn_game.clicked.connect(self._pick_game_dir)
        btn_octo = QPushButton("选清单文件...")
        btn_octo.clicked.connect(self._pick_octocache_file)
        game_btn_row = QHBoxLayout()
        game_btn_row.setSpacing(6)
        game_btn_row.addWidget(btn_steam)
        game_btn_row.addWidget(btn_game)
        game_btn_row.addWidget(btn_octo)
        grid.addWidget(lbl_game, 1, 0)
        grid.addWidget(self.game_path_edit, 1, 1)
        grid.addLayout(game_btn_row, 1, 2, 1, 2)

        # Row 2: Status & Master Data controls
        lbl_master = QLabel("主数据状态")
        lbl_master.setObjectName("SectionLabel")
        self.master_status_label = QLabel("正在加载主数据...")
        self.master_status_label.setStyleSheet("color: #62628E;")
        self.btn_update_master = QPushButton("在线更新主数据")
        self.btn_update_master.clicked.connect(self._update_master_online)
        btn_master_url = QPushButton("源地址 / 镜像")
        btn_master_url.clicked.connect(self._configure_master_url)
        btn_master_local = QPushButton("本地主数据...")
        btn_master_local.clicked.connect(self._pick_local_master)
        master_btn_row = QHBoxLayout()
        master_btn_row.setSpacing(6)
        master_btn_row.addWidget(self.btn_update_master)
        master_btn_row.addWidget(btn_master_url)
        master_btn_row.addWidget(btn_master_local)
        grid.addWidget(lbl_master, 2, 0)
        grid.addWidget(self.master_status_label, 2, 1)
        grid.addLayout(master_btn_row, 2, 2, 1, 2)

        self.manifest_status_label = QLabel("尚未加载游戏清单")
        self.manifest_status_label.setStyleSheet("color: #62628E; font-size: 12px;")
        grid.addWidget(self.manifest_status_label, 3, 1, 1, 3)

        grid.setColumnStretch(1, 1)
        root_layout.addWidget(cfg_card)

        # Filter & selection bar
        filter_row = QHBoxLayout()
        self.search_edit = QLineEdit()
        self.search_edit.setPlaceholderText("搜索角色名、ID 或期别...")
        self.search_edit.textChanged.connect(self._apply_filter)
        self.status_filter = QComboBox()
        self.status_filter.addItems(["全部角色", "未导入", "已导入", "有更新"])
        self.status_filter.currentIndexChanged.connect(self._apply_filter)
        btn_sel_all = QPushButton("全选当前")
        btn_sel_all.clicked.connect(lambda: self._set_visible_checked(True))
        btn_sel_none = QPushButton("取消全选")
        btn_sel_none.clicked.connect(lambda: self._set_visible_checked(False))
        btn_sel_upd = QPushButton("勾选可更新")
        btn_sel_upd.clicked.connect(self._select_updatable)
        btn_refresh = QPushButton("刷新列表")
        btn_refresh.clicked.connect(self._reload_catalog)
        filter_row.addWidget(self.search_edit, 2)
        filter_row.addWidget(self.status_filter)
        filter_row.addWidget(btn_sel_all)
        filter_row.addWidget(btn_sel_none)
        filter_row.addWidget(btn_sel_upd)
        filter_row.addWidget(btn_refresh)
        root_layout.addLayout(filter_row)

        # Character table
        self.table = QTableWidget(0, 6)
        self.table.setHorizontalHeaderLabels(["选择", "ID", "角色名", "所属期别", "服装数", "状态"])
        self.table.setAlternatingRowColors(True)
        self.table.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
        self.table.setEditTriggers(QAbstractItemView.EditTrigger.NoEditTriggers)
        self.table.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        self.table.setShowGrid(False)
        self.table.verticalHeader().setVisible(False)
        hdr = self.table.horizontalHeader()
        hdr.setSectionResizeMode(0, QHeaderView.ResizeMode.ResizeToContents)
        hdr.setSectionResizeMode(1, QHeaderView.ResizeMode.ResizeToContents)
        hdr.setSectionResizeMode(2, QHeaderView.ResizeMode.Stretch)
        hdr.setSectionResizeMode(3, QHeaderView.ResizeMode.Stretch)
        hdr.setSectionResizeMode(4, QHeaderView.ResizeMode.ResizeToContents)
        hdr.setSectionResizeMode(5, QHeaderView.ResizeMode.ResizeToContents)
        self.table.cellDoubleClicked.connect(self._toggle_row_checkbox)
        root_layout.addWidget(self.table, 3)

        # Action bar
        action_row = QHBoxLayout()
        self.btn_import = QPushButton("导入 / 更新选中角色")
        self.btn_import.setObjectName("PrimaryButton")
        self.btn_import.clicked.connect(self._start_batch_import)
        self.btn_retry = QPushButton("重试未完成")
        self.btn_retry.setEnabled(False)
        self.btn_retry.clicked.connect(self._retry_unfinished)
        self.btn_cancel = QPushButton("取消")
        self.btn_cancel.setEnabled(False)
        self.btn_cancel.clicked.connect(self._cancel_import)
        self.btn_uninstall = QPushButton("卸载选中角色")
        self.btn_uninstall.setObjectName("DangerButton")
        self.btn_uninstall.clicked.connect(self._uninstall_selected)
        self.btn_clear_cache = QPushButton("清理下载缓存")
        self.btn_clear_cache.clicked.connect(self._clear_cache)
        self.cache_label = QLabel("缓存：0 B")
        self.cache_label.setStyleSheet("color: #62628E; font-size: 12px;")

        action_row.addWidget(self.btn_import)
        action_row.addWidget(self.btn_retry)
        action_row.addWidget(self.btn_cancel)
        action_row.addSpacing(12)
        action_row.addWidget(self.btn_uninstall)
        action_row.addStretch(1)
        action_row.addWidget(self.cache_label)
        action_row.addWidget(self.btn_clear_cache)
        root_layout.addLayout(action_row)

        # Dual Progress bars (overall + live download/step sub-progress) & Log
        prog_grid = QGridLayout()
        prog_grid.setHorizontalSpacing(8)
        prog_grid.setVerticalSpacing(6)

        lbl_total = QLabel("总体进度")
        lbl_total.setObjectName("SectionLabel")
        self.progress_bar = QProgressBar()
        self.progress_bar.setRange(0, 100)
        self.progress_bar.setValue(0)
        self.progress_label = QLabel("就绪")
        self.progress_label.setStyleSheet("color: #62628E;")

        lbl_dl = QLabel("下载进度")
        lbl_dl.setObjectName("SectionLabel")
        self.sub_progress_bar = QProgressBar()
        self.sub_progress_bar.setRange(0, 100)
        self.sub_progress_bar.setValue(0)
        self.sub_progress_label = QLabel("空闲")
        self.sub_progress_label.setStyleSheet("color: #62628E; font-size: 12px;")

        prog_grid.addWidget(lbl_total, 0, 0)
        prog_grid.addWidget(self.progress_bar, 0, 1)
        prog_grid.addWidget(self.progress_label, 0, 2)
        prog_grid.addWidget(lbl_dl, 1, 0)
        prog_grid.addWidget(self.sub_progress_bar, 1, 1)
        prog_grid.addWidget(self.sub_progress_label, 1, 2)
        prog_grid.setColumnStretch(1, 2)
        prog_grid.setColumnStretch(2, 3)
        root_layout.addLayout(prog_grid)

        self.log_view = QPlainTextEdit()
        self.log_view.setReadOnly(True)
        self.log_view.setMaximumHeight(150)
        root_layout.addWidget(self.log_view, 1)

    def _log(self, text: str) -> None:
        self.log_view.appendPlainText(text)
        sb = self.log_view.verticalScrollBar()
        sb.setValue(sb.maximum())

    def _load_initial_master(self) -> None:
        try:
            self.master_data = load_master_data(
                preferred_dir=self.custom_master_dir,
                cache_dir=self.cache_root / "master",
            )
            info = f"{self.master_data.source_label}"
            if self.master_data.commit:
                info += f" · {self.master_data.commit}"
            if self.master_data.updated_at:
                info += f" ({self.master_data.updated_at})"
            self.master_status_label.setText(info)
            self._log(f"已加载主数据：{info}")
        except Exception as exc:
            self.master_status_label.setText(f"主数据加载失败：{exc}")
            self._log(f"[错误] 主数据加载失败：{exc}")

    def _initial_game_detect(self) -> None:
        if self.game_dir and self.game_dir.exists():
            res = validate_game_path(self.game_dir)
            if res.found:
                self._apply_game_detection(res)
                return
        res = auto_detect_steam_game()
        if res.found:
            self._apply_game_detection(res)
        else:
            self.manifest_status_label.setText(res.message)
            self._log(res.message)

    def _apply_game_detection(self, res) -> None:
        self.game_dir = res.game_dir
        self.octocache_path = res.octocache_path
        self.game_path_edit.setText(str(res.game_dir or res.octocache_path))
        self._save_settings()
        try:
            assert res.octocache_path is not None
            self.octo_db = load_octo_database(res.octocache_path)
            self.manifest_status_label.setText(
                f"清单版本 rev.{self.octo_db.revision_id} · Bundle {len(self.octo_db.asset_bundles)} · 音频/资源 {len(self.octo_db.resources)} · {res.octocache_path}"
            )
            self._log(f"{res.message}，清单路径：{res.octocache_path}")
            if getattr(res, "warning", ""):
                self._log(f"[警告] {res.warning}")
                QMessageBox.warning(self, "清单版本提示", res.warning)
            self._reload_catalog()
        except Exception as exc:
            self.octo_db = None
            self.manifest_status_label.setText(f"清单解析失败：{exc}")
            self._log(f"[错误] 清单解析失败：{exc}")

    def _pick_holopet_dir(self) -> None:
        chosen = QFileDialog.getExistingDirectory(self, "选择 HoloPet 根目录", str(self.holopet_root))
        if not chosen:
            return
        cand = Path(chosen)
        if not (cand / "theme" / "00000" / "theme.json").is_file():
            QMessageBox.warning(self, "无效的 HoloPet 目录", f"未在该目录下找到 theme/00000/theme.json：\n{cand}")
            return
        self.holopet_root = cand
        self.cache_root = self.holopet_root / "importer_cache"
        self.settings_path = self.cache_root / "settings.json"
        self.pet_path_edit.setText(str(self.holopet_root))
        self._save_settings()
        self._reload_catalog()
        self._refresh_cache_label()

    def _run_steam_detect(self) -> None:
        res = auto_detect_steam_game()
        if res.found:
            self._apply_game_detection(res)
        else:
            QMessageBox.information(self, "未自动检测到游戏", res.message)

    def _pick_game_dir(self) -> None:
        start = str(self.game_dir) if self.game_dir else ""
        chosen = QFileDialog.getExistingDirectory(self, "选择《hololive Dreams》游戏文件夹", start)
        if not chosen:
            return
        res = validate_game_path(chosen)
        if res.found:
            self._apply_game_detection(res)
        else:
            QMessageBox.warning(self, "未找到游戏清单", res.message)

    def _pick_octocache_file(self) -> None:
        chosen, _ = QFileDialog.getOpenFileName(self, "选择 octocacheevai 清单文件", str(self.game_dir or ""), "All Files (*)")
        if not chosen:
            return
        res = validate_game_path(chosen)
        if res.found:
            self._apply_game_detection(res)
        else:
            QMessageBox.warning(self, "清单无效", res.message)

    def _configure_master_url(self) -> None:
        text, ok = QInputDialog.getText(
            self,
            "配置主数据远程源 / 镜像地址",
            "请输入 HolodoriDB 主数据原始目录 URL（可直接填入 GitHub 镜像前缀）：",
            text=self.master_raw_url,
        )
        if ok and text.strip():
            self.master_raw_url = text.strip()
            self.custom_master_dir = None
            self._save_settings()
            self._log(f"主数据在线源已设为：{self.master_raw_url}")

    def _pick_local_master(self) -> None:
        chosen = QFileDialog.getExistingDirectory(self, "选择本地 holodori-db-jpn-diff 目录")
        if not chosen:
            return
        cand = Path(chosen)
        if not is_valid_master_dir(cand):
            QMessageBox.warning(self, "主数据不完整", "该目录缺少 Character.json / CharacterVoice.json 等必要主数据表。")
            return
        self.custom_master_dir = cand
        self._save_settings()
        self._load_initial_master()
        self._reload_catalog()

    def _update_master_online(self) -> None:
        if self.master_worker and self.master_worker.isRunning():
            return
        self._set_busy(True)
        self.progress_bar.setRange(0, 12)
        self.progress_bar.setValue(0)
        self._log(f"开始在线更新主数据：{self.master_raw_url}")
        self.master_worker = MasterUpdateWorker(self.cache_root / "master", self.master_raw_url)
        self.master_worker.progress.connect(self._on_progress)
        self.master_worker.finished_ok.connect(self._on_master_updated)
        self.master_worker.failed.connect(self._on_master_failed)
        self.master_worker.start()

    def _on_master_updated(self, master: MasterData) -> None:
        self.custom_master_dir = None
        self.master_data = master
        self._save_settings()
        info = f"{master.source_label}"
        if master.commit:
            info += f" · {master.commit}"
        if master.updated_at:
            info += f" ({master.updated_at})"
        self.master_status_label.setText(info)
        self._log(f"主数据更新成功：{info}")
        self._set_busy(False)
        self._reload_catalog()

    def _on_master_failed(self, err: str) -> None:
        self._set_busy(False)
        self._log(f"[错误] 主数据在线更新失败：{err}")
        QMessageBox.warning(
            self,
            "在线更新失败",
            f"无法从远程拉取主数据：\n{err}\n\n可点击「源地址 / 镜像」设置 GitHub 镜像，或继续使用内置主数据快照。",
        )

    def _reload_catalog(self) -> None:
        if not self.octo_db or not self.master_data:
            return
        self.catalog = discover_catalog(self.octo_db, self.master_data, self.holopet_root)
        self._populate_table()
        installed = sum(1 for item in self.catalog if item.installed)
        updatable = sum(1 for item in self.catalog if item.has_update)
        self.progress_label.setText(f"共发现 {len(self.catalog)} 位角色（已导入 {installed}，可更新 {updatable}）")

    def _populate_table(self) -> None:
        checked_cids = set(self._selected_cids())
        self.table.setRowCount(len(self.catalog))
        for row_idx, item in enumerate(self.catalog):
            chk = QTableWidgetItem()
            chk.setFlags(Qt.ItemFlag.ItemIsEnabled | Qt.ItemFlag.ItemIsUserCheckable | Qt.ItemFlag.ItemIsSelectable)
            chk.setCheckState(Qt.CheckState.Checked if item.cid in checked_cids else Qt.CheckState.Unchecked)
            chk.setData(Qt.ItemDataRole.UserRole, item.cid)
            self.table.setItem(row_idx, 0, chk)

            id_item = QTableWidgetItem(item.cid)
            id_item.setTextAlignment(Qt.AlignmentFlag.AlignCenter)
            self.table.setItem(row_idx, 1, id_item)

            name_item = QTableWidgetItem(_make_swatch_icon(item.accent_color), item.name)
            self.table.setItem(row_idx, 2, name_item)

            grp_item = QTableWidgetItem(item.grouping)
            self.table.setItem(row_idx, 3, grp_item)

            outfits_text = f"{item.installed_costumes}/{len(item.available_model_assets)}" if item.installed else str(len(item.available_model_assets))
            outfit_item = QTableWidgetItem(outfits_text)
            outfit_item.setTextAlignment(Qt.AlignmentFlag.AlignCenter)
            self.table.setItem(row_idx, 4, outfit_item)

            if item.has_update:
                st_text = f"有更新 ({item.update_reason})"
                st_color = QColor("#D97706")
            elif item.installed:
                st_text = "已导入"
                st_color = QColor("#15803D")
            else:
                st_text = "未导入"
                st_color = QColor("#64748B")
            st_item = QTableWidgetItem(st_text)
            st_item.setForeground(st_color)
            st_item.setTextAlignment(Qt.AlignmentFlag.AlignCenter)
            self.table.setItem(row_idx, 5, st_item)

        self._apply_filter()

    def _apply_filter(self) -> None:
        kw = self.search_edit.text().strip().lower()
        mode = self.status_filter.currentIndex()
        for row_idx, item in enumerate(self.catalog):
            match_kw = (
                not kw
                or kw in item.cid
                or kw in item.name.lower()
                or kw in item.short_name.lower()
                or kw in item.grouping.lower()
            )
            match_mode = (
                mode == 0
                or (mode == 1 and not item.installed)
                or (mode == 2 and item.installed)
                or (mode == 3 and item.has_update)
            )
            self.table.setRowHidden(row_idx, not (match_kw and match_mode))

    def _toggle_row_checkbox(self, row: int, _col: int) -> None:
        item = self.table.item(row, 0)
        if item:
            item.setCheckState(
                Qt.CheckState.Unchecked if item.checkState() == Qt.CheckState.Checked else Qt.CheckState.Checked
            )

    def _set_visible_checked(self, checked: bool) -> None:
        state = Qt.CheckState.Checked if checked else Qt.CheckState.Unchecked
        for row in range(self.table.rowCount()):
            if not self.table.isRowHidden(row):
                it = self.table.item(row, 0)
                if it:
                    it.setCheckState(state)

    def _select_updatable(self) -> None:
        for row, item in enumerate(self.catalog):
            it = self.table.item(row, 0)
            if it:
                it.setCheckState(Qt.CheckState.Checked if item.has_update else Qt.CheckState.Unchecked)

    def _selected_cids(self) -> List[str]:
        result: List[str] = []
        for row in range(self.table.rowCount()):
            it = self.table.item(row, 0)
            if it and it.checkState() == Qt.CheckState.Checked:
                cid = it.data(Qt.ItemDataRole.UserRole)
                if cid:
                    result.append(str(cid))
        return result

    def _update_retry_button(self) -> None:
        has_retry = len(self.retry_cids) > 0
        busy = (self.import_worker is not None and self.import_worker.isRunning()) or (
            self.master_worker is not None and self.master_worker.isRunning()
        )
        self.btn_retry.setText(f"重试未完成 ({len(self.retry_cids)})" if has_retry else "重试未完成")
        self.btn_retry.setEnabled(has_retry and not busy)

    def _set_busy(self, busy: bool) -> None:
        self.btn_import.setEnabled(not busy)
        self.btn_uninstall.setEnabled(not busy)
        self.btn_clear_cache.setEnabled(not busy)
        self.btn_update_master.setEnabled(not busy)
        self.btn_cancel.setEnabled(busy and self.import_worker is not None)
        self._update_retry_button()

    def _on_progress(self, cur: int, total: int, msg: str) -> None:
        self.progress_bar.setRange(0, max(1, total))
        self.progress_bar.setValue(cur)
        self.progress_label.setText(msg)

    def _on_sub_progress(self, cur: int, total: int, msg: str, live_bytes: int) -> None:
        self.sub_progress_bar.setRange(0, max(1, total))
        self.sub_progress_bar.setValue(min(cur, max(1, total)))
        suffix = f" · 本次已下载 {_format_bytes(live_bytes)}" if live_bytes > 0 else ""
        self.sub_progress_label.setText(f"{msg}{suffix}")

    def _launch_import_for_cids(self, cids: List[str]) -> None:
        if not self.octo_db or not self.master_data:
            QMessageBox.warning(self, "未就绪", "请先选择有效的游戏目录（含 octocacheevai）并确保主数据已加载。")
            return
        if "review-game-hololive-dreams.com" in self.octo_db.url_format:
            QMessageBox.warning(
                self,
                "清单无法下载",
                "当前清单指向已关闭的 review 测试服务器，下载会报 403。\n请先启动一次《hololive Dreams》刷新清单，或选择游戏根目录（含 octo\\pdb\\...\\octocacheevai）。",
            )
            return
        self.sub_progress_bar.setRange(0, 100)
        self.sub_progress_bar.setValue(0)
        self.sub_progress_label.setText("正在初始化下载队列...")
        self.import_worker = BatchImportWorker(
            cids=cids,
            holopet_root=self.holopet_root,
            game_dir=self.game_dir,
            octo_db=self.octo_db,
            master=self.master_data,
            cache_root=self.cache_root,
        )
        self.import_worker.log_line.connect(self._log)
        self.import_worker.progress.connect(self._on_progress)
        self.import_worker.sub_progress.connect(self._on_sub_progress)
        self.import_worker.finished_all.connect(self._on_import_finished)
        self._set_busy(True)
        self.import_worker.start()

    def _start_batch_import(self) -> None:
        cids = self._selected_cids()
        if not cids:
            QMessageBox.information(self, "未选择角色", "请先在列表中勾选至少一位要导入或更新的角色。")
            return
        self._launch_import_for_cids(cids)

    def _retry_unfinished(self) -> None:
        if not self.retry_cids:
            return
        self._log(f"开始续传/重试未完成角色（已缓存文件将自动复用）：{', '.join(self.retry_cids)}")
        self._launch_import_for_cids(list(self.retry_cids))

    def _cancel_import(self) -> None:
        if self.import_worker and self.import_worker.isRunning():
            self.import_worker.request_cancel()
            self.btn_cancel.setEnabled(False)
            self._log("正在取消当前任务，请稍候...")

    def _on_import_finished(self, succeeded: int, failed: int, cancelled: bool, stats: dict, unfinished_cids: list) -> None:
        self.import_worker = None
        self.retry_cids = list(unfinished_cids)
        self._set_busy(False)
        self._reload_catalog()
        self._refresh_cache_label()
        summary = (
            f"任务结束：成功 {succeeded}，失败 {failed}"
            + ("（已取消）" if cancelled else "")
            + f" | 本地复用 {stats.get('local_game_hit', 0)}，缓存命中 {stats.get('cache_hit', 0)}，"
            f"CDN 下载 {stats.get('cdn_downloaded', 0)}（{_format_bytes(stats.get('bytes_downloaded', 0))}）"
        )
        self._log(summary)
        self.progress_label.setText(summary)
        if not self.retry_cids:
            self.sub_progress_bar.setRange(0, 100)
            self.sub_progress_bar.setValue(100 if succeeded > 0 else 0)
            self.sub_progress_label.setText("全部下载任务已完成" if succeeded > 0 else "空闲")
        else:
            self.sub_progress_label.setText(f"剩余 {len(self.retry_cids)} 位未完成，可点击「重试未完成」断点续传")
        if succeeded > 0 and failed == 0 and not cancelled:
            QMessageBox.information(
                self,
                "导入完成",
                f"已成功导入/更新 {succeeded} 位角色。\n如 HoloPet 正在运行，可在面板点击「重新扫描角色」立即切换使用。",
            )

    def _uninstall_selected(self) -> None:
        cids = [cid for cid in self._selected_cids() if any(it.cid == cid and it.installed for it in self.catalog)]
        if not cids:
            QMessageBox.information(self, "无可卸载角色", "请先勾选已导入的角色。")
            return
        reply = QMessageBox.question(
            self,
            "确认卸载角色",
            f"确定卸载选中的 {len(cids)} 位角色吗？\n\n将删除对应 characters/、model/、theme/ 目录；\n用户自定义数据（custom/<ID>）将被完整保留。",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if reply != QMessageBox.StandardButton.Yes:
            return
        removed = 0
        for cid in cids:
            try:
                uninstall_character(self.holopet_root, cid)
                self._log(f"已卸载角色 {cid}（保留 custom/{cid}）")
                removed += 1
            except Exception as exc:
                self._log(f"[错误] 卸载角色 {cid} 失败：{exc}")
        self._reload_catalog()
        QMessageBox.information(self, "卸载完成", f"已卸载 {removed} 位角色。")

    def _refresh_cache_label(self) -> None:
        self.cache_label.setText(f"缓存：{_format_bytes(cache_size_bytes(self.cache_root))}")

    def _clear_cache(self) -> None:
        size = cache_size_bytes(self.cache_root)
        if size == 0:
            QMessageBox.information(self, "清理缓存", "当前下载与临时缓存为空。")
            return
        reply = QMessageBox.question(
            self,
            "清理下载缓存",
            f"确定清理 {_format_bytes(size)} 的临时下载与通用动作缓存吗？\n（不会影响已导入到 HoloPet 的角色，也不会删除已更新的主数据）",
            QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
        )
        if reply != QMessageBox.StandardButton.Yes:
            return
        freed = clear_download_cache(self.cache_root)
        self._refresh_cache_label()
        self._log(f"已清理缓存，释放 {_format_bytes(freed)}。")


def run_gui() -> int:
    app = QApplication.instance() or QApplication(sys.argv)
    app.setStyle("Fusion")
    palette = app.palette()
    palette.setColor(QPalette.ColorRole.Highlight, QColor("#DEF4FF"))
    palette.setColor(QPalette.ColorRole.HighlightedText, QColor("#292727"))
    palette.setColor(QPalette.ColorRole.Accent, QColor("#28C3FF"))
    app.setPalette(palette)
    app.setApplicationName("HoloPetImporter")
    app.setStyleSheet(STYLESHEET)
    win = ImporterMainWindow()
    win.show()
    return app.exec()
