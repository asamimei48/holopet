# HoloPet 独立角色导入工具

独立于 HoloPet 本体之外的 PySide6 桌面导入器，用于直接从本机安装的《hololive Dreams》游戏目录读取最新 Octo 清单（`octocacheevai`），自动复用本地缓存并按需直连官方 CDN 提取角色 Live2D 模型、物理、表情、全量 200 动作、语音、BGM 及主题。

## 主要功能

- **Steam 自动探测 + 手动选择**：自动定位 Steam AppID `4282500` 安装目录并选取最高版本号的 `octocacheevai`（游戏更新后自动识别新版本清单与新增服装）。
- **本地缓存复用 + 官方 CDN 按需拉取**：优先读取游戏本地 `octo/v1`、`octo/v2` 与内置缓存，缺失文件直连官方 CDN 下载并校验文件大小和 MD5。
- **主数据快照 + 一键在线更新**：内置 `HolodoriDB/holodori-db-jpn-diff` 12 张核心主数据表快照，支持点击「在线更新主数据」拉取最新版本（支持自定义 GitHub 镜像 URL 或本地目录）。
- **增量更新 & 严格保留用户数据**：支持更新已有角色（如新服装、新语音），仅替换 `characters/<ID>`、`model/<ID>`、`theme/<ID>`，绝不覆盖 `custom/<ID>` 与已编辑的 `touch-map.json`。
- **角色卸载 & 缓存清理**：支持在界面内直接卸载已导入角色（仍保留 `custom/<ID>`）和清理临时下载缓存。

## 启动与打包

- **直接启动 GUI**：双击 `start-importer.bat`（自动使用 `.venv` 启动 PySide6 界面）。
- **打包为独立 EXE**：双击 `build-importer-exe.bat`，将在 `dist\HoloPetImporter.exe` 生成单文件可执行程序，可直接放到 HoloPet 根目录与 `HoloPet.exe` 同级使用。
- **命令行模式（可选）**：
  ```powershell
  .\.venv\Scripts\python.exe main.py --cli --game "游戏目录" --list
  .\.venv\Scripts\python.exe main.py --cli --game "游戏目录" --import-ids 00014
  .\.venv\Scripts\python.exe main.py --cli --uninstall-ids 00014
  ```
