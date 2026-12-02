# Third-Party Licenses & Notices

HoloPet and its standalone importer tool incorporate or depend on the following third-party open-source packages, proprietary SDKs, fonts, and community data sources. All copyrights remain the property of their respective owners.

---

## 1. Frontend / Node.js Dependencies (`package.json`)

| Package | License | Repository / Source |
|---|---|---|
| React (`react`, `react-dom`) | MIT | https://github.com/facebook/react |
| Vite (`vite`, `@vitejs/plugin-react`) | MIT | https://github.com/vitejs/vite |
| TypeScript (`typescript`, `@types/react`, `@types/react-dom`) | Apache-2.0 / MIT | https://github.com/microsoft/TypeScript |
| Tauri JS API & Plugins (`@tauri-apps/api`, `@tauri-apps/cli`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-opener`) | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| Playwright (`playwright`, dev/test only) | Apache-2.0 | https://github.com/microsoft/playwright |

---

## 2. Native Desktop / Rust Dependencies (`src-tauri/Cargo.toml`)

| Crate | License | Repository / Source |
|---|---|---|
| `tauri`, `tauri-build` | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-plugin-opener`, `tauri-plugin-dialog` | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| `serde`, `serde_json` | Apache-2.0 OR MIT | https://github.com/serde-rs/serde |
| `walkdir` | Unlicense OR MIT | https://github.com/BurntSushi/walkdir |
| `windows-sys` | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |

---

## 3. Standalone Python Importer Dependencies (`importer/requirements.txt`)

| Package | License | Repository / Source |
|---|---|---|
| `PySide6` (Qt for Python) | LGPL-3.0-only OR GPL-2.0-only OR GPL-3.0-only | https://doc.qt.io/qtforpython-6/ |
| `UnityPy` | MIT | https://github.com/K0lb3/UnityPy |
| `Pillow` | MIT-CMU | https://github.com/python-pillow/Pillow |
| `numpy` | BSD-3-Clause | https://github.com/numpy/numpy |
| `pycryptodome` | BSD-2-Clause / Public Domain (Unlicense) / MIT | https://github.com/Legrandin/pycryptodome |
| `cridecoder` | MIT | https://pypi.org/project/cridecoder/ |
| `requests` | Apache-2.0 | https://github.com/psf/requests |
| `PyInstaller` (build/packaging only) | GPL-2.0-or-later with Bootloader Exception | https://github.com/pyinstaller/pyinstaller |

Transitive UnityPy / decompression libraries installed in the importer environment include `lz4` (BSD-3-Clause), `brotli` (MIT), `texture2ddecoder` (MIT), `etcpak` (MIT), `astc-encoder-py` (MIT), and `fmod_toolkit` (MIT).

> **Note on PySide6 (LGPL-3.0):** PySide6 is licensed under the GNU Lesser General Public License v3.0 (LGPLv3). If redistributing a frozen binary built with PyInstaller, ensure compliance with LGPLv3 obligations (including providing license text and allowing relinking/replacement of LGPL libraries or providing the Python source code).

---

## 4. Live2D Cubism SDK Core

- **File:** `public/live2d/live2dcubismcore.min.js`
- **Copyright:** © Live2D Inc.
- **License:** Live2D Proprietary Software License Agreement — https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html
- **Notice:** Live2D Cubism Core is proprietary software provided by Live2D Inc. Redistribution and commercial/non-commercial use must comply with the Live2D Cubism SDK License Agreement.

---

## 5. Fonts & Base UI Assets (`theme/00000/assets/`)

- **Noto Sans CJK / KR** (`NotoSansSCTC-ExtraBold.ttf`, `NotoSansKR-Black-Subset.ttf`): SIL Open Font License 1.1 (OFL-1.1) — © Google / Adobe.
- **LINE Seed Sans** (`LINESeedSans_A_XBd.ttf`): SIL Open Font License 1.1 (OFL-1.1) — © LY Corporation.
- **TT-RoGSanSrfStdN-Bd** (`TT-RoGSanSrfStdN-Bd.ttf`) and shared UI sprites (`ui_999_*`): Extracted from *hololive Dreams* client UI assets; see the Game IP & Fan Project Notice below.

---

## 6. Community Master Data & Game IP Notice

- **Master Data Snapshot (`importer/data/master/`)**: Sourced from the community-maintained repository [`HolodoriDB/holodori-db-jpn-diff`](https://github.com/HolodoriDB/holodori-db-jpn-diff).
- **Fan Project Disclaimer**: *hololive*, *hololive Dreams*, and all character designs, Live2D models, voices, music, and related artwork are trademarks and copyrights of **COVER Corporation** and **QualiArts, Inc.** This project is an unofficial, non-commercial fan tool and is not affiliated with, endorsed by, or sponsored by COVER Corporation or QualiArts, Inc. Character models, voices, and themes are not distributed in this repository and are imported locally by users from their own game installation.
