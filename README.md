# HoloPet

<p align="center">
  <strong>基于 Tauri + Live2D Cubism 的《hololive Dreams》风格 Windows 桌面角色伴侣与独立资源导入工具</strong><br/>
  <em>A Windows Live2D desktop companion inspired by hololive Dreams, built with Tauri, React, and a standalone PySide6 character importer.</em>
</p>

<p align="center">
  <a href="#中文说明">中文说明</a> ·
  <a href="#english">English</a> ·
  <a href="THIRD_PARTY_LICENSES.md">Third-Party Licenses</a>
</p>

| 角色切换与桌面立绘 / Character Select & Desktop Companion | 活页控制面板与语音组合 / Binder Controls & Combinations |
| :---: | :---: |
| ![Character Select](docs/screenshots/preview-character-select.png) | ![Controls & Combinations](docs/screenshots/preview-controls.png) |

---

## 中文说明

### 核心特性

- **原生多窗口桌面伴侣**：基于 Tauri + React + WebGL + Live2D Cubism，以独立透明窗口呈现 Live2D 角色、游戏风格活页控制面板、台词对话框与悬浮圆形按钮。
- **高还原活页 UI 与角色主题**：还原角色专属配色、物理摆动挂件、原版按钮动画与音效；支持服装切换、分类语音浏览、官方角色/系统语音组合、口型同步、表情与图形性能调节。
- **自定义组合 & 音频导入**：
  - **新增自定义组合**：在活页夹「组合」页直接选取动作、表情、本地语音文件与台词原文，创建属于自己的互动组合；无官方组合的角色还可指定「入场组合」。
  - **导入自定义 BGM**：在「声音」页支持为角色导入或替换本地背景音乐，并独立调节系统 / BGM / 语音三路音量。
- **高级组合编辑器**：独立编辑器窗口提供四项完整创作能力：
  - **多轨时间轴编辑**：结合音频波形预览，在任意时间点编排多段动作、表情事件及面部参数关键帧（泪光 `ParamTear`、脸红 `ParamCheek` / `ParamCheek2`），支持拖拽微调与实时预览。
  - **组合库与单文件导出/导入**：集中编辑、删除自定义与高级组合，支持将语音及关联动作/表情打包导出为单文件组合包（`.json`）分享或导入。
  - **触控区域与部位映射**：开启网格高亮后直接在模型上点选网格划分触控部位（`touch-map.json`），并为不同部位绑定专属触发组合。
- **干净本体 + 独立导入工具**：本仓库**不包含任何角色模型、语音、BGM 或立绘**，仅提供空白本体、默认蓝色主题（`theme/00000`）与独立 PySide6 导入工具（`importer/`）。导入工具自动读取本地 Steam 版《hololive Dreams》最新 `octocacheevai` 清单、复用本地缓存并按需直连官方 CDN 提取资源，支持双进度条、断点续传、一键更新主数据、增量更新（严格保留 `custom/` 用户数据）与角色卸载。

### 快速开始

#### 1. 导入角色（独立工具）

确保本机已安装《hololive Dreams》（并至少启动一次至标题界面以生成最新清单），运行：

```powershell
.\importer\start-importer.bat
```

- 首次运行自动创建 `.venv` 并安装依赖；自动探测或手动选择游戏目录 → 勾选角色 → 点击「导入 / 更新选中角色」。
- 如需打包单文件独立导入器 EXE，运行 `.\importer\build-importer-exe.bat`。

#### 2. 运行 / 打包 HoloPet 本体

前置环境：**Node.js (LTS)**、**Rust 工具链**、**Windows WebView2**。

```powershell
npm install                                          # 安装前端依赖
npm run tauri dev                                    # 开发模式启动（或双击 start-dev.bat）
npm run build                                        # 编译前端
npm test                                             # 前端单元测试
cargo test --manifest-path src-tauri/Cargo.toml --lib # Rust 单元测试
.\build-exe.bat                                      # 打包干净便携版到 release\HoloPet
```

### 目录结构

```text
holopet/
├── src/                 # React + TypeScript 前端、Live2D 渲染器与高级组合编辑器
├── src-tauri/           # Tauri Rust 原生窗口、托盘、资源隔离与组合包读写
├── public/              # Cubism Core、着色器与通用 UI 音效
├── theme/00000/         # 默认无角色蓝色基础主题（不含角色专属素材）
├── characters/          # 运行时角色配置与触控映射（默认空白，由导入工具生成）
├── model/               # 运行时模型、动作、表情与语音（默认空白）
├── custom/              # 用户自定义语音、BGM、组合与高级时间轴数据（更新/卸载时严格保留）
└── importer/            # 独立 PySide6 角色导入工具与主数据快照
```

### 更多文档

- [程序架构与扩展手册](ARCHITECTURE.md) · [独立导入工具说明](importer/README.md) · [多角色资源规范](characters/README.md) · [主题资源规范](theme/README.md) · [语音与组合](VOICE_COMBINATIONS.md) · [动作与待机](GRAPHICS_AND_IDLE.md) · [第三方许可与版权声明](THIRD_PARTY_LICENSES.md)

---

## English

### Features

- **Native Multi-Window Desktop Companion**: Built with Tauri, React, WebGL, and Live2D Cubism, rendering the Live2D character, game-style binder control panel, speech bubble, and floating action orbs as separate transparent native Windows windows.
- **Game-Style Binder UI & Per-Character Themes**: Features per-character palettes, swinging binder key-charms, authentic UI animations & SFX, outfit switching, categorized voice browser, official combinations, lip-sync, and graphics controls.
- **Custom Combinations & BGM Import**:
  - **Custom Combinations**: Create custom voice + motion + expression + subtitle combinations directly in the Binder's Combination tab, and assign an auto-play entry combination for characters without official sets.
  - **Custom BGM Import**: Import or replace local background music tracks per character in Sound settings with independent System / BGM / Voice volume sliders.
- **Advanced Combination Editor**: Dedicated multi-tab editor window for deep customization:
  - **Multi-Track Timeline**: Synchronize audio waveform previews with timed motion/expression events and smooth facial parameter keyframes (`ParamTear`, `ParamCheek`, `ParamCheek2`).
  - **Library & Bundle Sharing**: Edit or delete custom/advanced combinations and export/import portable single-file `.json` combination bundles (including audio and referenced motions/expressions).
  - **Touch Regions & Mesh Mapping**: Visually highlight Live2D meshes, group them into named touch regions (`touch-map.json`), and bind specific combinations to each body region.
- **Clean Distribution + Standalone Importer**: This repository contains **zero character assets**. It ships only the blank HoloPet app, a neutral default blue theme (`theme/00000`), and a standalone PySide6 importer (`importer/`) that reads your local *hololive Dreams* `octocacheevai` manifest, reuses local cache, and downloads missing assets on demand with MD5 checks, dual progress bars, resumable retries, online master data updates (`HolodoriDB`), and safe updates/uninstallation (always preserving `custom/`).

### Quick Start

#### 1. Import Characters (Standalone Importer)

Ensure *hololive Dreams* is installed locally (and launched once to the title screen so its updated `octocacheevai` exists), then run:

```powershell
.\importer\start-importer.bat
```

- Automatically sets up `importer\.venv` on first launch; auto-detect or select your game folder, check characters, and click **导入 / 更新选中角色**.
- To build a standalone `HoloPetImporter.exe`, run `.\importer\build-importer-exe.bat`.

#### 2. Run & Build HoloPet

Prerequisites: **Node.js (LTS)**, **Rust toolchain**, and **Windows WebView2**.

```powershell
npm install                                          # Install frontend dependencies
npm run tauri dev                                    # Run in dev mode (or double-click start-dev.bat)
npm run build                                        # Build frontend
npm test                                             # Run frontend unit tests
cargo test --manifest-path src-tauri/Cargo.toml --lib # Run Rust unit tests
.\build-exe.bat                                      # Build clean portable release to release\HoloPet
```

### Disclaimer & Licenses

This is an unofficial, non-commercial fan project and is not affiliated with **COVER Corporation** or **QualiArts, Inc.** All *hololive* / *hololive Dreams* intellectual property belongs to their respective owners. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for open-source, Live2D Cubism Core, font, and data attributions.
