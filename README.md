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
- **高还原活页 UI 与角色主题**：支持角色专属配色、动态挂件物理摆动、原版按钮动画与音效、语音目录、服装切换以及自定义语音/BGM/组合（保存在 `custom/`，升级角色不覆盖）。
- **干净本体 + 独立导入工具**：本仓库**不包含任何角色模型、语音、BGM 或角色专属立绘**，仅提供空白本体、默认蓝色主题（`theme/00000`）与独立 PySide6 导入工具（`importer/`）。
- **本地清单 + 官方 CDN 按需提取**：导入工具自动探测本机 Steam 版《hololive Dreams》（或手动指定游戏目录），读取最新 `octocacheevai` 清单，优先复用本地缓存并按需直连官方 CDN 拉取缺失资源，支持双进度条、断点续传、一键在线更新主数据、增量更新与角色卸载。

### 快速开始

#### 1. 导入角色（独立工具）

确保本机已安装《hololive Dreams》（并至少启动一次至标题界面以生成最新清单），然后双击启动导入工具：

```powershell
.\importer\start-importer.bat
```

- 首次运行会自动创建 `.venv` 并安装 `requirements.txt` 依赖；
- 选择游戏目录（或点击「自动探测 Steam」）→ 勾选角色 → 点击「导入 / 更新选中角色」；
- 如需打包单文件独立导入器 EXE，运行 `.\importer\build-importer-exe.bat`。

#### 2. 运行 / 打包 HoloPet 本体

前置环境：**Node.js (LTS)**、**Rust 工具链**、**Windows WebView2**。

```powershell
# 安装前端依赖
npm install

# 开发模式启动（或直接双击 start-dev.bat）
npm run tauri dev

# 前端构建 & 单元测试
npm run build
npm test

# Rust 单元测试
cargo test --manifest-path src-tauri/Cargo.toml --lib

# 打包干净便携版（输出到 release\HoloPet）
.\build-exe.bat
```

### 目录结构

```text
holopet/
├── src/                 # React + TypeScript 前端与 Live2D 渲染器
├── src-tauri/           # Tauri Rust 原生窗口、托盘与资源包加载
├── public/              # Cubism Core、着色器与通用 UI 音效
├── theme/00000/         # 默认无角色蓝色基础主题（不含角色专属素材）
├── characters/          # 运行时角色配置（默认空白，由导入工具生成）
├── model/               # 运行时模型、动作、表情与语音（默认空白）
├── custom/              # 用户自定义语音/BGM/组合（更新或卸载时严格保留）
└── importer/            # 独立 PySide6 角色导入工具与主数据快照
```

### 更多文档

- [程序架构与扩展手册](ARCHITECTURE.md) · [独立导入工具说明](importer/README.md) · [多角色资源规范](characters/README.md) · [主题资源规范](theme/README.md) · [语音与组合](VOICE_COMBINATIONS.md) · [动作与待机](GRAPHICS_AND_IDLE.md) · [第三方许可与版权声明](THIRD_PARTY_LICENSES.md)

---

## English

### Features

- **Native Multi-Window Desktop Companion**: Built with Tauri, React, WebGL, and Live2D Cubism, rendering the Live2D character, game-style binder control panel, speech bubble, and floating action buttons as separate transparent native Windows windows.
- **Game-Style Binder UI & Per-Character Themes**: Supports per-character palettes, swinging binder key-charms, authentic UI button animations & SFX, categorized voice browser, outfit switching, and user-created custom voices/BGM/combinations (safely isolated under `custom/`).
- **Clean Distribution + Standalone Importer**: This repository contains **zero character Live2D models, voices, BGM, or character-specific artwork**. It ships only the blank HoloPet app, a neutral default blue theme (`theme/00000`), and a standalone PySide6 importer (`importer/`).
- **Local Manifest + On-Demand Official CDN Extraction**: The importer auto-detects your local Steam installation of *hololive Dreams* (or any selected game folder), reads the latest `octocacheevai` manifest, reuses local Octo cache files, and downloads missing assets on demand with MD5 verification, dual progress bars, resumable retries, one-click master data updates (`HolodoriDB`), incremental updates, and clean uninstallation.

### Quick Start

#### 1. Import Characters (Standalone Importer)

Make sure *hololive Dreams* is installed locally (and launched once to the title screen so its updated `octocacheevai` exists), then run:

```powershell
.\importer\start-importer.bat
```

- First launch automatically creates `importer\.venv` and installs dependencies from `requirements.txt`.
- Auto-detect or select your game folder, check the characters you want, and click **导入 / 更新选中角色**.
- To build a standalone single-file executable (`HoloPetImporter.exe`), run `.\importer\build-importer-exe.bat`.

#### 2. Run & Build HoloPet

Prerequisites: **Node.js (LTS)**, **Rust toolchain**, and **Windows WebView2**.

```powershell
# Install frontend dependencies
npm install

# Run in development mode (or double-click start-dev.bat)
npm run tauri dev

# Build frontend & run tests
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml --lib

# Build a clean portable Windows release (outputs to release\HoloPet)
.\build-exe.bat
```

### Disclaimer & Licenses

This is an unofficial, non-commercial fan project and is not affiliated with **COVER Corporation** or **QualiArts, Inc.** All *hololive* / *hololive Dreams* intellectual property belongs to their respective owners. See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for open-source, Live2D Cubism Core, font, and data attributions.
