# HoloPet 程序逻辑与扩展手册

本文是 HoloPet 的维护者入口，面向后续接手的开发者和 agent。它解释程序如何启动、窗口如何通信、模型与角色资源如何解析、播放逻辑如何组合，以及新增角色时应修改哪些文件。代码是最终事实来源；当实现变更时，请同步更新本文与相关专项说明。

## 1. 系统概览

HoloPet 是一个 Windows 桌面 Live2D 程序，由 React/TypeScript 前端、Tauri 2/Rust 原生端和嵌入在 `src/viewer/cubism/framework/` 的 Live2D Cubism Framework 组成。前端负责页面、WebGL 渲染与播放状态；Rust 负责文件系统、文件选择、窗口管理、主题磁盘读取和应用级设置。React 页面之间通过 Tauri 事件通信，不直接共享 JavaScript 内存。

```text
Tauri main window (main)
  ├─ PetApp：模型状态所有者、Live2D/WebGL、动作/表情/语音/BGM
  ├─ controls window：活页夹、角色/服装/语音/设置/组合 UI
  ├─ dialogue window：人物台词框
  ├─ floating window：菜单、关闭和拖动圆按钮
  └─ advanced-editor window：时间轴/组合库/触摸映射编辑器

ControlsApp ──pet-control-action──> PetApp
ControlsApp <──pet-control-state─── PetApp
Tauri Rust commands：读写资源、选文件、窗口位置/尺寸、置顶和点击穿透
```

五个窗口由 `src-tauri/tauri.conf.json` 声明：`main`、`controls`、`dialogue`、`floating` 使用无边框透明 WebView，`advanced-editor` 是带系统边框、可缩放的普通窗口（首次打开时才创建）。窗口 URL 参数决定 React 挂载哪个根组件：默认是 `PetApp`，`?controls` 是 `ControlsApp`，`?dialogue` 是 `DialogueApp`，`?floating` 是 `FloatingControls`，`?advanced-editor` 是 `AdvancedCombinationEditor`。

启动加载动画**不是 WebView**：`src-tauri/src/splash.rs` 在 `run()` 最开始由 `splash::start()` 起一个线程，创建 120×120 的原生 Win32 分层窗口（屏幕工作区居中、置顶、点击穿透、`WS_EX_TOOLWINDOW`、不抢焦点），按 DPI 选择 `src-tauri/assets/splash-frames-{1,1.5,2,3}x.png` 里预渲染的 30 帧（由 `scripts/build_splash_frames.py` 生成，复刻 CSS 的三角形蒙版 + 旋转圆图；**桌面浮层不带阴影**，否则在浅色壁纸上像一块黑斑），用 `UpdateLayeredWindow` 逐帧贴图。**像素必须预乘 alpha**（`AC_SRC_ALPHA` 的语义），否则半透明边缘会发黑、整个窗口看起来是黑底。主窗口在**模型真正画出两帧之后**才调用 `close_splash` → `splash::finish()`（`PetApp.waitForPaintedModel` 等待 `renderer.totalFrames` 前进；加载失败时立即关闭），绘制线程自行销毁窗口；另有 20 秒兜底和 `catch_unwind`，splash 失败绝不影响启动。**不要改回 WebView splash**：WebView2 运行时初始化会让动画晚出现数秒，这正是原生窗口要解决的问题。

新增原生 WebView 窗口时，必须与现有窗口使用相同的 `additionalBrowserArgs`（当前为 `--autoplay-policy=no-user-gesture-required`），WebView2 初始化配置不能分叉。**凡是会创建窗口的 Tauri 命令必须声明为 `async`**：同步命令在主线程执行，而窗口创建需要同一个事件循环，同步创建会把自己等死，表现为整个应用卡死（`open_advanced_editor` 就是这样踩过的）。

## 2. 目录地图

```text
src/                         React 页面、主状态、Live2D 渲染器与 UI 组件
src/viewer/cubism/           模型包装、Cubism 运行时、动作/表情/参数/物理
src-tauri/src/               Rust 命令、角色扫描、主题、窗口与持久化
characters/<五位ID>/         角色资料与触摸命中映射
model/<五位ID>/<服装>/       每套服装的 model3、MOC3、纹理、物理和动作
model/<五位ID>/shared/       该角色跨服装共享的表情、语音、BGM 和组合清单
custom/<五位ID>/             用户在程序内新增的自定义组合及音频
theme/<五位ID>/              可运行的角色 UI 主题包
assets-source/               公共游戏资源原始来源；通常不是运行时路径
scripts/                     角色创建、导入、检查与资源准备脚本
```

`src-tauri/src/resource_packs.rs::workspace_root()` 从当前可执行文件向上查找包含 `model/` 的目录；开发与打包时，程序根目录因此应包含 `characters/`、`model/` 和 `theme/`。角色共享资源严格限定在 `model/<ID>/shared`；没有跨角色的全局共享资源目录。

发行时把 EXE 与 `characters/`、`model/`、`theme/` 一起放置。`custom/` 在第一次添加自定义组合时自动创建，应与 `model/` 同属程序资源根目录。`public/` 和 Vite `dist/` 用于前端静态资源，不替代模型或动态角色主题目录。

## 3. 启动和跨窗口状态

### 启动

1. `src/main.tsx` 立即按 URL 参数挂载窗口页面，并以打包内置的 Mio 主题作为首屏回退；主题事件订阅与运行时主题读取在首屏之后异步完成，不能阻塞 UI。该入口也挂载全局指针输入、游戏按钮动画和按钮皮肤组件。
2. Rust `src-tauri/src/lib.rs::run()` 初始化窗口位置记忆与主题状态，注册 Tauri 插件和命令，然后创建四个窗口。
3. `PetApp` 等待 Canvas 准备好后，调用 `find_startup_model` 找模型。角色选择优先级为用户记住的角色、`characters/active.json`、排序后的第一个可用模型；角色配置决定该角色默认服装。
4. `PetApp` 扫描并装入模型。成功后保存已安装角色选择，设置 renderer、主题、BGM、默认姿势和开场组合。
5. 控制窗口初始隐藏；浮动圆按钮负责打开控制窗口。台词窗口仅在有台词时显示。

### 事件协议

协议定义在 `src/petControls.ts`：

- `pet-control-action`：控制页向 `main` 窗口发命令，例如切模型、播放动作、改音量、改变组合分类。
- `pet-control-state`：主窗口向 `controls`、`dialogue`、`floating` 发布 `ControlState` 快照。状态唯一由 `PetApp` 持有，其他窗口不自行扫描模型或播放资源。
- `pet-control-visibility`：同步控制窗口可见状态。

控制页通过 `emitTo('main', CONTROL_ACTION, action)` 请求操作，主窗口用 `usePetEvent` 订阅并在一个 `switch` 中处理。新交互通常应增加一个 `ControlAction`，在主窗口实现状态变更，再把所需状态字段加入 `ControlState` 和发布依赖。不要在 ControlsApp 直接改模型或另建一套播放器状态。

`usePetEvent` 对异步注册 listener 的组件卸载做清理；新增窗口必须发送 `sync` 请求，并订阅 `CONTROL_STATE`，否则它可能等不到首个状态快照。

## 4. Live2D 加载和渲染

### 资源读取

Rust `scan_model_dir` 检查模型目录、读取 model3 文件名并扫描当前模型动作；随后通过角色 ID 找到该角色 profile 和 `shared` 目录，扫描共享语音、音乐、表情、游戏语音目录及组合清单。扫描结果包含：角色资料、可用服装、当前服装动作、共享表情/语音/BGM、触摸区域和组合 manifest。

`loadModelPackageFromDisk` 根据 `.model3.json` 的 `FileReferences` 读取 MOC3、贴图以及可选 physics 文件。贴图转换成临时 Blob URL 并上传 WebGL；模型销毁时撤销 URL。Physics 文件未读取成功时当前加载器将其视为非致命缺失，但正式模型应保证 model3 引用的资源完整。Cubism 运行库及渲染器位于 `src/viewer/cubism/` 和 `src/viewer/`。

`read_package_file` 读取指定 package 目录下的资源。`read_runtime_file` 仅从程序根目录读取经过规范化和 canonicalize 校验的运行时相对路径，当前用于 `custom/` 自定义语音；不要把不可信的绝对路径交给它。

这三个读文件的命令（`read_package_file`、`read_runtime_file`、`read_audio_preview`）返回 `tauri::ipc::Response` 原始字节，前端拿到的是 `ArrayBuffer`。**不要改回 `Result<Vec<u8>>`**：那会走 serde→JSON，把 5 MB 贴图编码成约 20 MB 的 `[137,80,78,71,…]` 文本，再在 JS 里解析成数百万个 number。模型包刻意不走 `asset://` 协议：协议响应会进入 WebView2 的网络/磁盘缓存，切模型后旧贴图可能继续驻留，而 IPC 字节没有 URL 缓存层，上传 GPU 并撤销 Blob URL 后即可回收。贴图加载在 `readPackageBytes` 之后立即 `URL.revokeObjectURL`（解码后的 `HTMLImageElement` 仍持有像素），不必等模型销毁才释放。磁盘读放在 `spawn_blocking` 里，避免阻塞主线程或 async reactor。

### 加载顺序和竞态

模型每次开始加载都会增加 `loadGeneration`，取消旧动作、表情、组合和语音请求，并清理上一模型的选择状态。新扫描结果和模型只有在 generation 仍然匹配时才安装，旧异步任务发现过期后停止，避免慢请求覆盖新选择。组合和动作/表情也有独立 request ID。

主加载流程在 `src/PetApp.tsx::loadModelFromDirectory`：

1. 扫描当前服装与角色共享资源。
2. 读取 `.model3.json`、MOC3、纹理和物理文件。
3. 初始化 `Live2DModelWrapper`、WebGL renderer、触摸区域和图形设置。
4. 应用角色组合 manifest 的 `defaults.motion` 与 `defaults.expression`；若没有组合默认值，则用当前服装的待机记忆。
5. 挂载模型并更新角色、服装、动作、表情、语音列表。
6. 角色变化时切换到 `character.json::themeId` 对应的主题；同一角色换装不覆盖用户手选主题。
7. 按角色资源列表启动或续播 BGM，再播放角色开场组合（若存在）。

外部模型可以通过原生目录选择器载入，但不属于安装角色包：它没有自动主题、共享资源或跨角色组合保证。安装模型扫描由 `resource_packs::models()` 递归发现 `model/<ID>/` 中的 `.model3.json`。

## 5. 动作、待机、表情、物理与口型

### 动作和待机

`HoloDoriMotionManager` 管理一次性动作；`PoseLayers` 负责动作基础姿势与独立循环待机之间的合成。手动动作点击一次播放一次，动作结束保留其终点参数。待机动作持续循环，并以初始化时采样的姿势作为参考，只叠加相对变化；因此待机不会把手动动作结束后的身体/眼睛姿势强行恢复。重置会停止手动动作、恢复模型参数默认值并继续现有待机。待机选择按模型目录写入浏览器 `localStorage`。

动作文件从当前服装的 `motions/` 递归扫描。组合中的动作字段会按相对路径或文件名匹配当前服装动作，所以同一角色不同服装可以有不同动作文件；不要把另一服装的动作路径硬写成所有服装通用。

详细姿势叠加说明和调试依据见 [GRAPHICS_AND_IDLE.md](GRAPHICS_AND_IDLE.md)。

### 表情和物理

表情从 `model/<ID>/shared/expressions/` 扫描，默认名称优先使用 model3 登记名。选空表情会清除表达式覆盖。模型加载、换服装时都重新建立表达式管理器。

物理由模型自己的 `.model3.json` 引用 `.physics3.json`，Cubism Framework 更新物理；物理参数、物理文件和贴图属于原模型资源，不由角色主题管理。编辑模型后要检查 model3 引用、文件路径和 MOC 的参数兼容性。

### 语音和口型

语音播放器在 `PetApp` 中创建一份 HTMLAudioElement，通过 Web Audio analyser 读取实时振幅，再写入模型 `ParamMouthOpenY` 或兼容参数 `ParamLipSync`。口型设置不依赖 Unity；设置为不驱动口型的组合会关闭该组合的振幅写入。

语音音量与软件总音量相乘。语音支持 WAV、MP3、OGG、M4A、AAC、FLAC。普通角色语音目录在 `shared/voices/`；组合可以按顺序播放 `files` 中的后续片段。分段音频应保留独立文件和顺序元数据，不要在导入时随意拼接 WAV。

控制面板的游戏语音页由 `pet-voices.json` 的分组和语音记录生成，只播放音频与原文，不附带动作或表情。组合页则播放完整组合。具体游戏记录转换和已知资源约束见 [VOICE_COMBINATIONS.md](VOICE_COMBINATIONS.md) 与 `characters/README.md`。

## 6. 组合系统

组合结构在 `src/combinations.ts`，最少包含 `id`、`name`、`text`、`voice`、`motion`、`expression`、`lipSync` 和 `systemEvents`。清单版本为 1，根对象包括 `characterId`、`characterName`、`defaults` 和 `combinations`。

普通角色/系统组合来自 `model/<ID>/shared/pet-combinations.json`；系统分类依 `systemEvents` 是否非空识别，普通 character 分类依其为空识别。缺动作、表情或音频的记录不会显示为可播放组合。`availableCombinations` 将动作解析到当前服装，并验证共享表达式、语音确实存在。随机播放只在当前分类内选，条目多于一项时避免连续重复上一条。

播放一个组合时，主窗口先取消正在播放的旧组合并并行读取当前服装动作、角色共享表情和语音。全部资源准备完成后才一起开始：先启动语音播放，再启动动作与表情，更新三个选择框和台词。错误或过期请求不会启动部分组合，也不会覆盖较新的状态。开场组合 ID 来自角色 profile；换装组合 ID 也来自 profile。

高级编辑器顶部列出当前角色的 `custom` 与 `advanced-custom` 条目；打开条目会载入原文、custom 语音和时间轴，删除会同步移除清单记录与对应语音，保存已有条目会传递 `existingId` 覆盖原记录和原语音文件。编辑器窗口关闭时隐藏而不销毁，因此可以反复打开。

### 用户自定义组合

组合设置页保留简单的普通自定义组合录入（单动作、单表情、语音和原文），并用独立按钮打开普通桌面窗口 `advanced-editor`。该窗口提供音频预览/波形、时间标尺、动作/表情/参数轨道、拖动关键点和秒数精调。动作来自当前服装，表情来自当前角色 shared；参数轨道目前限定为 `ParamTear`、`ParamCheek`、`ParamCheek2`。时间字段可输入到 0.01 秒；事件按音频播放 `currentTime` 触发，实际视觉更新精度受渲染帧率约束。Tauri `pick_audio_file` 打开文件管理器，`read_audio_preview` 读取用户选择的音频供窗口预览；保存时 `add_custom_combination` 验证角色 ID、模型目录、轨道资源路径、时间与参数值，并将音频复制到：

```text
custom/<角色ID>/voices/<文件名>.<音频扩展名>
custom/<角色ID>/pet-custom-combinations.json
custom/<角色ID>/bgm/<文件名>.<音频扩展名>
custom/<角色ID>/entry-combination.json
```

官方组合列表为空（`pet-combinations.json` 的 `combinations` 为 0，缺资源角色属于这种情况）时，组合页会出现「入场组合」选择器：`scan_model_dir` 返回 `official_combination_count` 与 `entry_combination`，选择结果由 `set_entry_combination` 写入 `custom/<角色ID>/entry-combination.json`（值为空则删除），加载模型时优先用 `character.json::startupCombinationId`，为空则用该入场组合播放。这样没有官方组合的角色也能自定义进入时播放的组合。每个角色有自己的清单和音频目录。只有角色完全没有 BGM（`shared/music` 无音频）时，声音页才显示「导入自定义 BGM」：`pick_audio_file` 选文件后 `install_custom_bgm` 把它复制到 `custom/<角色ID>/bgm/`，**每个角色只保留一个文件**（再次导入会先清空该目录），`scan_model_dir` 把它作为 `custom_bgm` + `custom_bgm_dir` 返回并使用 asset 协议播放，与游戏自带 `shared/music` 区分；**自带 BGM 在导入时做过降音量预处理，所以自定义 BGM 默认乘以 `CUSTOM_BGM_GAIN`（0.5）播放**，避免比游戏音乐明显更吵；自带 BGM 的角色调用该命令会被拒绝。扫描模型时只合并当前角色的自定义 manifest，并把其音频列入当前角色的 voice 列表。普通新增条目标记 `category: "custom"`，高级新增条目标记 `category: "advanced-custom"`；组合页分别显示“自定义”和“高级自定义”，随机播放也按所选范围过滤。新增后立即加入当前运行状态；重启/重新扫描会从磁盘清单恢复。旧版组合仍保存一个 `motion` 和 `expression` 字段；高级组合额外保存 `timeline: { version, events, parameterKeyframes }`，旧版条目无需迁移。播放高级组合前先预载音频与所有轨道资源，语音开始后由 `AdvancedCombinationManager` 以播放器 `currentTime` 为时钟触发动作/表情请求，并逐帧计算参数值。相邻参数关键点间使用 smoothstep 平滑插值，首个关键点前不覆盖模型参数，最后一个关键点后保持末值。手动停止语音、开始新语音/组合或切换模型会停止旧时间轴。该版本复用现有动作与表情播放接口；动作重叠的优先级/混合策略暂不处理。

### 组合包的导入导出

组合库页可以把一条自定义/高级自定义组合导出成单个文件，也可以导入别人的组合包。实现是 Rust 的 `combination_bundle.rs`（命令 `export_combination_bundle` / `import_combination_bundle`），不需要额外依赖：

- 包体是一份 JSON（默认文件名 `<组合名>.hpcb.json`），`format` 为 `holopet-combination-bundle`、`version` 为 1，内含 `combination` 记录和按原始相对路径索引的 `files`（`role` 为 voice/motion/expression，内容为 base64）。
- **导出**会带上语音，以及组合用到的所有动作和表情：`motion`/`expression` 字段和 `timeline.events` 里引用的每一个文件都会写入包内。
- **导入**先校验 `characterId`：组合包只属于导出时的角色，导入到别的角色会直接失败并提示先切换角色。通过后把语音写进 `custom/<角色ID>/voices/`，动作/表情写进 `custom/<角色ID>/assets/{motions,expressions}/`，并把记录里的路径改写成这些新位置；组合记录重新生成 ID 后追加到该角色的自定义清单，有 `timeline` 的归为 `advanced-custom`。
- 导入的素材不写进角色包：`scan_model_dir` 会把 `custom/<角色ID>/assets/motions|expressions` 合并进动作/表情列表，路径是程序根目录相对路径，前端用 `read_runtime_file` 读取（`PetApp` 里按 `custom/` 前缀分流）。
- 导入导出按角色隔离，切换角色后组合库看到的是该角色的清单；`custom/<ID>/` 下的素材要随程序一起迁移或备份。

持久化自定义组合示例：

```json
{
  "version": 1,
  "characterId": "00014",
  "characterName": "大神ミオ",
  "defaults": { "motion": "", "expression": "" },
  "combinations": [
    {
      "id": "custom-00014-<唯一编号>",
      "name": "显示名称",
      "text": "语音原文",
      "voice": "custom/00014/voices/example.wav",
      "motion": "motions/example.motion3.json",
      "expression": "expressions/example.exp3.json",
      "lipSync": true,
      "systemEvents": [],
      "category": "custom"
    }
  ]
}
```

新增命令目前只负责添加，不自动播放；UI 将分类切换到“自定义”并选中新增条目，用户可以通过现有重播或随机操作播放。不要将自定义文件写入模型目录、其他角色目录或 `shared`，也不要修改既有组合清单。

## 7. BGM、音量和用户偏好

`src/useBgm.ts` 持有一个跨服装复用的 BGM 播放器。资源相同的换装不会重启当前曲目；跨角色切换到新列表时更换播放列表。单首音乐循环，多首按列表顺序循环；失败文件跳过。第一首在模型加载完成后延迟 500ms 开始，后续切歌没有该延迟。BGM 走 Tauri asset protocol 流式读取，避免将大音频转成 IPC 数组。

音量设置各自保存在 localStorage：

| 设置 | 键 | 默认值 | 实际输出 |
|---|---|---:|---|
| 软件总音量 | `pet.masterVolume.v1` | 100% | 与 BGM/语音独立值相乘 |
| BGM 音量 | `pet.bgmVolume.v1` | 15% | BGM × 总音量 |
| 语音音量 | `pet.voiceVolume.v1` | 50% | 语音 × 总音量 |
| 人物缩放 | `pet.scale.v1` | 100%（缩放值 4，等于旧版的 400%） | 限制在 50%–200%（缩放值 2–8） |
| 待机动画 | `pet.idle.v1:<模型目录>` | 角色默认 | 每个模型目录各自保存 |

窗口位置与是否启用记忆由 Rust `window_memory.rs` 保存到 Tauri 应用配置目录。记忆主窗口、controls 和 dialogue 的位置/尺寸；浮动按钮按实现固定回屏幕工作区右下角。禁用记忆时清除/不记录窗口位置。角色选择也由 Rust 写入应用配置，记忆的是角色 ID，重新启动后选其默认服装；`characters/active.json` 是首次/无有效记忆时的回退。主题偏好单独保存在应用配置中，不与角色选择或窗口位置混用。

## 8. 触摸、拖动、透明窗口和控制页

角色触摸区域在 `characters/<ID>/touch-map.json`，模型目录可以放同名文件覆盖角色级映射。每项用 `drawableIds` 指定一个或多个 ArtMesh；不写时把 `id` 当作 drawable ID。渲染器只对可见、有不透明度的 mesh 做三角形命中测试；隐藏 mesh 不命中。命中规则分两种模式：**该角色没有任何有效映射时**，所有可见网格都参与命中，用户点击角色（不是拖动）会从该角色“一言1”至“一言10”组合中随机播放，并显示实际 ArtMesh ID；**只要存在任意一条能对上当前模型 ArtMesh 的映射**，整个角色切换为严格模式，只有映射到的网格能命中、拖动和触发组合，未映射网格全部失效。映射若引用的 ArtMesh 一个都不存在（换错模型、手改出错），按无效映射处理并回退到默认模式，避免角色变成拖不动。这样新角色开箱即可拖动，配置映射后又能精确控制可点击部位。

控制面板 `ControlsWindow` 在独立窗口中呈现游戏风格活页夹。`BinderNavigation` 提供角色、DATA、设置三个一级入口；服装和语音是 DATA 子页，设置页有“声音/图形/角色/组合”四个标签。`ControlsApp` 只负责选择页和把用户操作发给主窗口。语音页顶部标签与活页夹文本由 `VoiceSelectPage` 组件负责。

高级组合工具 `AdvancedCombinationEditor` 是独立窗口中的四个页面。它是普通桌面工具窗口：中文界面，样式全部在 `AdvancedCombinationEditor.css`（深色、不套用 `theme/` 的游戏主题），改样式不要牵扯角色主题；窗口标题在 `tauri.conf.json` 的 `advanced-editor` 条目。

- **时间轴编辑**（Timeline editor）：导入一段语音，在时间轴上添加多个动作、表情和 `ParamTear`/`ParamCheek`/`ParamCheek2` 关键点；保存为高级自定义组合，或从列表页打开已有组合覆盖保存。
- **组合库**（Combination library）：单独管理普通自定义和高级自定义组合。打开会回到时间轴页并载入全部资源；删除只删除当前角色 `custom/<ID>/` 下的自定义语音和清单条目，不修改角色包内资源。
- **触摸映射**（Touch mapping）：按当前角色实际发现的 ArtMesh/部位选择组合范围。每个部位只保存组合 ID 数组；点击该部位时从数组中随机选择一条播放。数组为空或部位没有配置时，保持原有默认行为，从名称为“一言1”到“一言10”的组合中随机选择。配置只属于当前角色，不会串到其他角色。
- **ArtMesh 映射**（ArtMesh mapping）：列出当前服装模型实际存在的全部 ArtMesh。用户选择一个网格、输入自定义部位名（脸、左手等）并添加映射；同一个 ArtMesh 只能属于一个部位。未映射的 ArtMesh 不参与点击命中，也不能拖动人物窗口。选中网格后可独立打开“显示当前网格”，只在画布上绘制该网格的三角网格。

触摸映射文件为 `custom/<角色ID>/touch-combinations.json`：

```json
{
  "version": 1,
  "characterId": "00014",
  "regions": {
    "ArtMesh74": ["combination-id-1", "combination-id-2"]
  }
}
```

`regions` 的键必须是状态中提供的部位 ID（通常为 ArtMesh ID），值只允许填写当前角色组合清单中的 ID。编辑器保存时不会复制组合内容，因此组合名称、动作、表情或语音变化仍由组合清单统一管理。

ArtMesh 映射保存为当前服装目录下的 `touch-map.json`，例如 `model/00014/00014_001/touch-map.json`。它覆盖角色目录中的 `characters/<ID>/touch-map.json`，因此不同服装可以有不同的 ArtMesh 映射。文件格式为部位数组：

```json
[
  { "id": "touch-face-1234abcd", "name": "脸", "drawableIds": ["ArtMesh74"] },
  { "id": "touch-left-hand-5678efgh", "name": "左手", "drawableIds": ["ArtMesh181", "ArtMesh180"] }
]
```

存在映射时，只有 `drawableIds` 中的可见网格会参与三角形命中测试；隐藏或未映射网格不触发点击、拖动或触摸组合。角色完全没有映射时按上面的默认规则处理——所有可见网格可命中，点击播“一言1–10”随机组合。

`FloatingControls` 在另一个透明窗口显示人物旁的菜单、关闭、拖动圆钮。窗口顶层由 Rust HWND 置顶维护，不靠 React 的 `z-index`；人物、面板和台词窗口都可以分别拖动。控件窗口点击穿透由 hit-test hook 与 Rust `controls_input` 配合控制。游戏样式资源集中在 `theme/` 和 `assets-source/`，游戏按钮/活页动画实现分别在 `GameButtonMotion.tsx`、`useBinderMotion.ts`、`binderOpening.ts`、`binderPhysics.ts` 等文件。

角色台词由 `PetApp` 写入共享状态，独立 `DialogueApp` 显示。组合和已知原文的普通语音可更新文本；语音页点击只在活页夹的 transcript 区显示文本。换模型时清除台词，播放结束不清除，下一次发言更新。台词窗口可独立拖动，置顶状态跟随人物窗口。

### 游戏 UI 动画和声音

- `ControlsWindow` 把固定标题/波浪与可滚动正文分开；正文渐隐不覆盖滚动条，页切换时滚动位置回顶。
- `useBinderMotion` 从当前主题读取入场时间轴；`binderOpening.ts` 计算外框、内页和挂件平面矩阵，外框/书脊同步，内页和标题使用独立时间轴。`BinderPhysics` 根据原生窗口移动速度模拟红色书脊、链条和狼图案挂件摆动。
- `GameButtonMotion.tsx` 负责按钮按压动画，`GameButtonSkins.tsx` 根据主题选择按钮图层。真实素材出处、色值、尺寸和动画证据见 `theme/README.md`；修改时复用主题配置与组件，不在页面里手绘近似素材。
- `TabSkin.tsx` 把语音/设置顶部分类标签的蒙版剪影与 `gradation`/`frame` 九宫格按元素像素尺寸烘成单张位图（切片边界取整、相邻切片精确平铺，不重叠——这几层带半透明描边，重叠会让接缝处的 alpha 叠两遍而发亮）；CSS 的 `mask-border`/`border-image` 在分数像素上会把接缝露出下层，形成 1px 线。蒙版只烘 alpha 剪影、不烘颜色，所以标签仍保留 `opacity: .85` 的半透明观感。素材经 `assetImage.ts` 加载：`asset://` 属跨源，直接画进 canvas 会污染导致 `toDataURL` 抛错，必须先 `fetch` 成 blob URL 再解码。
- 按压/回弹轨道把按钮放大到主题峰值（当前 `motion.release` 为 1.10），满宽按钮会向左右各溢出宽度的 5%。两层裁切都要让开：滚动容器的 padding box 会裁后代绘制，正文的 `mask-image` 只覆盖被遮罩元素**自己的 border box**（加宽 `mask-size` 无效）。因此 `.pet-controls-window` 向左外扩、`.pet-controls-content` 用负边距把遮罩盒撑宽再用 padding 把内层内容推回原位；余量由 `theme.ts::binderScrollBleed` 按主题 `motion.release` 峰值和活页夹行宽算出（`--binder-scroll-bleed`），不要写死像素。右侧用 `scrollbar-gutter: stable` 让不滚动页面的裁切边也留出滚动条宽度。
- `commonUiAssets.ts` 将原游戏开面板/点击音 `se_sys_cmn_pkg-tap.wav`、关闭面板音 `se_sys_cmn_pkg-back.wav`，以及 loading 圆、三角蒙版和阴影以内联资源打进前端。`uiSounds.ts` 播放短音，音量乘软件总音量。播放顺序是：启动时用 Web Audio 解码内联 WAV，点击时直接从 `AudioBuffer` 播放（不依赖 WebView2 的 `<audio>` 媒体管线、编解码组件或自动播放策略）；只有 Web Audio 不可用时才退回打包的 `/sounds/*.wav`，再退回内联 data URL。发布版在别的机器上听不到点击音，先查这条链路而不是音量设置。这些公共资源不随角色主题切换。
- 模型加载动画固定三角形蒙版，只旋转其下方圆图；圆的旋转速率取自游戏动画。来源和尺寸记录在 `theme/README.md`。

## 9. 设置页与图形质量

声音页的音量行按游戏 **Option → Sound** 页面移植（预制体 `tools/button/title-sound-controls-prefab.json` 里的 `DialogCanvas/Parent/Dialog/ContentRoot/OptionColumnList/OptionColumnListCell`）：整行是 `OptionContents` 面板，底图 `ui_999_base_r40_9s`、外描边 `ui_999_outline_w4_r40_9s`；左侧 `Label`，右侧固定长度的 `ValueSlider`（`MinusButton` / `Slider` / `PlusButton` / `SliderValue`）。滑条轨道颜色取游戏 `Background`（黑色 15%），填充与手柄描边用主题 accent；手柄 `ui_999_base_r24_9s` + `ui_999_outline_w3_r24_9s`，圆形按钮 `ui_999_base_r44_9s` + `ui_999_outline_w6_r44_9s`，图标 `ui_999_ico_minus` / `ui_999_ico_plus`。所有图形都来自这些原素材（作为 CSS mask 使用），**颜色按五色主题取色，不要保留游戏的蓝色 #28C2FF**。预制体按 0.6 缩放到界面（行高 80→48px、滑条 430→258px、手柄/按钮 48→29px、图标 32→19px）。实现见 `src/VolumeRow.tsx`。设置页分为“声音、图形、角色、组合”四个标签。声音包含总音量、BGM 音量和语音音量；图形包含渲染设置和人物缩放；角色包含角色/主题/服装、触摸网格、窗口位置记忆、待机、动作、语音、表情与人物置顶；组合包含角色/系统/自定义分类、选择/随机/重播、自定义组合录入，以及 `ParamTear`、`ParamCheek`、`ParamCheek2` 三个模型参数滑条。参数范围和默认值从当前 Live2D MOC 运行时读取，改变后覆盖当前模型参数，重置时清除覆盖并回到模型默认值；切换模型重新读取参数，不写回模型文件。控制页只收集输入并发出 action，具体模型、窗口和主题操作分别由主窗口或 Rust 命令执行。

图形设置定义在 `src/viewer/graphics.ts`，默认渲染比例 1×、遮罩分辨率 256、高精度遮罩关闭、三线性过滤、各向异性 1×、60 FPS。变化经 `Live2DModelWrapper.applyGraphics` 即时作用在当前 WebGL renderer，并保存到 `pet.graphics.v1`；不重载模型、不打断动作。GPU 能力不足的值会被禁用或限制。渲染比例影响绘制像素，不改变人物逻辑缩放。当前没有抗锯齿选项。

## 10. 动态主题

角色主题目录为 `theme/<五位ID>/`：

- `theme.json`：主题身份、角色五色、用途色槽、字体、图标、控件尺寸、动画参数和角色页布局。
- `assets/`：游戏原始角色图、共享 UI 图片、字体等运行资源。
- `derived/`：由原素材编译产生、运行时直接使用的组合图和九宫格图片。
- `source/`：证据、源配置或加工来源记录。
- `derived/binder-charms.json`：活页夹挂件参数。**挂件是可选的**：缺原素材的角色（导入时没有 `img_chr_key_band/chain/ring/wiring`、`img_chr_motif_main/sub`）只写空对象 `{}`，`build_binder.py` 不产出 `binder-band/chain/motif.png`，Rust `appearance.rs` 只在条目存在时才要求对应派生图，前端 `BinderCharms` 没有条目就整体不渲染。

`theme/active.json` 是首次默认主题。之后主题选择记入应用配置。角色跨角色切换时以 `characters/<ID>/character.json::themeId` 自动选择主题；同角色换装保留手动主题。`src/theme.ts` 管前端加载/缓存/版本，Rust `appearance.rs` 从 EXE 附近磁盘读取并严格校验主题资源路径；运行时切主题或点“重新加载主题”无需重编译。主题资源缺失/结构错误时主题切换失败并保留旧主题，不能影响模型资源包。角色缺少标题标志图（`img_chr_motif_icon_default_main_<ID>`）时，主题的 `motif` 回退为共享的 `ui_999_ico_talent.png`（holomem 角色页页头用的统一图标），不要用几何占位图代替。缺少的其他角色图案一律做成**全透明**、不再画外轮廓：挂件（`img_chr_key_band/chain/ring/wiring`、`img_chr_motif_main/sub`）由 `build_binder.py` 直接不产出挂件层；活页夹滚动底纹（`img_chr_motif_bg_` → `derived/binder-background-tile.png`）、按钮/语音标签图案（`img_chr_motif_icon_light_main_` → `theme.buttonMotif`）和 `img_chr_motif_icon_default_main_` 的占位图都必须 alpha 全 0，否则圆环会分别出现在滚动底纹、按钮和顶部标签上。唯一保留占位图案的是切换角色用的圆形头像 `img_chr_icon_normal_`：缺原图时画成 **color4（角色主色，也就是界面上那个大的彩色圆）实心圆盘**，不再画内圈小圆。

活页夹标题上方的小字保留游戏分组名：`theme.json` 的 `header.grouping` 取 `Character.regularCharacterGroupingNameLangId` 在 `LangCharacter_Jpn` 里的文本（如 `ホロライブ 2期生`、`ホロライブゲーマーズ`、`ホロライブ EN Advent`）；**只有该文本为空时才写「卒業生」**（当前是 8 个缺资源角色）。`characterPage.subtitle` 仍是共享的「たいせつな仲間たち」。

**所有主题视觉变更应同步 `theme/README.md`。** 遵守现有游戏原资源和配置结构；新增角色不可把 Mio 头像、颜色、挂件或专属图案当作通用素材。主题生成脚本为 `theme/build_theme.py`，开发/正式构建的 pre-script 会编译当前有效主题。

专项资源证据与真实尺寸、色值、动画来源、主题更换规范见 [theme/README.md](theme/README.md)。

## 11. 新增角色完整流程

以下顺序能让新角色逐步可用。五位数字角色 ID 是所有资源目录、主题和模型发现的主键；显示名不参与路径匹配。

### A. 创建空骨架

在项目根目录执行：

```powershell
python scripts/create_character.py --id 00038 --name "角色名" --short-name "简称"
```

脚本拒绝覆盖已存在角色，生成 `characters/<ID>/character.json`、空 `touch-map.json`、`model/<ID>/shared/{voices,expressions,music}` 目录和未完成的 `theme/<ID>/theme.template.json`。它不会复制别的角色模型或伪造角色素材。

### B. 导入或整理模型

安装服装放在 `model/<ID>/<模型文件夹>/`，每个服装目录至少包含可解析的 `*.model3.json` 及它引用的 MOC3、纹理和 physics。文件夹名建议和 `.model3.json` 基名一致，服装用序号区分。`model/<ID>/shared/` 放该角色所有服装共用的资源：

```text
model/<ID>/
  <ID>_001/                 服装1的模型、动作、物理、贴图
  <ID>_002/                 服装2，独立模型与动作
  shared/
    voices/                 普通语音和组合语音文件
    expressions/            各服装兼容的共享表情
    music/                  角色 BGM 播放列表
    pet-voices.json         游戏角色语音页分类/原文目录
    pet-combinations.json   角色/系统完整组合与默认动作/表情
```

动作从每套服装自身递归扫描；语音、表情、BGM、角色语音目录与组合属于该角色，放在 shared。若服装表情实际不兼容，不要错误地强行共用，应让该角色的资源组织或扫描逻辑明确支持服装专属表达式。

若来源为 HoloDori 游戏提取结果，使用 `python scripts/import_game_character.py --id <ID>`。导入脚本依赖已下载的 HoloDori 模型、本地主数据和解码语音；仔细阅读 `characters/README.md` 的输入位置、覆盖保护和下载行为。此脚本不是普通模型目录的必要步骤，不要对用户编辑文件盲目重跑。

### C. 填写角色 profile

编辑 `characters/<ID>/character.json`：

```json
{
  "version": 1,
  "id": "00038",
  "name": "角色名",
  "themeId": "00038",
  "defaultModel": "00038_001",
  "touchMap": "touch-map.json",
  "startupCombinationId": "角色开场组合ID",
  "costumeCombinationIds": ["换装组合1", "换装组合2", "换装组合3"]
}
```

`defaultModel` 必须和发现到的模型 label 对应。`startupCombinationId` 与换装组合 ID 必须存在于该角色 shared 组合清单，否则行为是跳过，不会借用其他角色组合。编辑 `characters/active.json` 的 `id` 只影响首次启动/没有有效用户记忆时默认角色；已记住的角色优先。

### D. 配置组合、语音目录和默认姿势

组合清单为 `model/<ID>/shared/pet-combinations.json`，版本为 1，`characterId` 必须与目录 ID 一致（允许 `chr-` 前缀）。`defaults.motion` 是首选待机动作，会解析到默认服装或当前服装；`defaults.expression` 是默认共享表情。普通组合要求动作、表情、语音均存在，漏资源条目会被过滤。SystemVoice 事件信息只用于分类，桌宠不执行游戏内系统事件。

游戏语音页目录为 `pet-voices.json`，要求 `version: 1`、`audioOnly: true`、角色 ID 正确，类别项包含 `id`、`name`、`order`、`voices`，每条语音要能解析一个或多个 shared 音频文件。游戏语音页不播放组合动作或表情。

自定义语音无需手工预建清单；在程序组合页添加后自动写到 `custom/<ID>/`。但要在分发给其他机器时一起保存/迁移 `custom/`，它不是角色包导入脚本生成的共享资源。

### E. 制作主题

收集该角色原版五色、正常头像、底纹、主标志/挂件、页面标题及角色专属 UI 图。完善 `theme/<ID>/theme.template.json`，补齐真实资源到 `assets/` 与来源证据到 `source/`，转换为有效 `theme.json`，然后：

```powershell
python theme/build_theme.py 00038
```

检查 `theme/<ID>/derived/` 输出和主题配置，再在运行中的控制面板选择或重新加载主题。主题包能被动态发现，但缺资源或字段错误时不会成为可用选项。必须同步 `theme/README.md`；详细清单见其中“以后换角色”。

### F. 触摸映射与发现

在 `characters/<ID>/touch-map.json` 写入实际模型 ArtMesh 的语义映射。不要复制另一角色的 mesh ID。留空数组时程序仍可按当前可见网格拖动并显示实际 ArtMesh ID，但不会有可信的部位名称映射。

新增 `model/<ID>/` 后点击控制面板“刷新角色和服装列表”，或重启程序。无需重编译 EXE。跨角色切换验证模型、主题、共享语音/表情/BGM、开场组合和主题头像均属于正确角色。

## 12. 持久化位置速查

| 数据 | 保存位置 | 作用域 |
|---|---|---|
| 默认角色 | `characters/active.json` | 安装包默认值 |
| 角色名称/默认服装/主题/组合 ID | `characters/<ID>/character.json` | 角色 |
| 触摸区 | `characters/<ID>/touch-map.json`，模型目录可覆盖 | 角色或服装 |
| 动作、模型参数 | 当前服装目录 | 单套服装 |
| 语音、表情、音乐、组合 | `model/<ID>/shared/` | 同角色服装共享 |
| 自定义组合及音频 | `custom/<ID>/` | 单角色，用户数据 |
| 游戏 UI 主题 | `theme/<ID>/` | 单角色主题 |
| 用户最近角色/主题/窗口位置 | Tauri 应用配置目录 | 当前用户 |
| 缩放、声音、待机、图形设置 | WebView localStorage | 当前应用 WebView；待机按模型 key 隔离 |

不要把用户偏好写进 `character.json`；不要把模型文件写进 theme；不要把角色间共享误认为服装间共享。

## 13. 重要源码入口

| 领域 | 入口/模块 | 职责 |
|---|---|---|
| 前端入口 | `src/main.tsx` | 根据 URL 参数挂载四个窗口页面，并装入全局主题/指针/按钮组件 |
| 主状态和渲染 | `src/PetApp.tsx` | 模型加载、控制动作、播放调度、状态发布 |
| 面板/高级编辑器 | `src/ControlsApp.tsx`, `src/AdvancedCombinationEditor.tsx` | 活页控制、独立普通桌面时间轴编辑窗口 |
| 控制协议 | `src/petControls.ts` | 状态和 action 类型、事件名、listener hook |
| 组合 | `src/combinations.ts`, `src/advancedCombinationManager.ts` | manifest 类型、范围过滤、时间轴播放、平滑参数插值和随机选择 |
| 音乐 | `src/useBgm.ts` | 播放列表、流式加载、循环、音量和切角色处理 |
| 模型文件 | `src/viewer/cubism/resources.ts` | model3、MOC3、texture、physics 读取 |
| Cubism 包装 | `src/viewer/cubism/model.ts` | 模型初始化、图形/参数/效果接口 |
| 动作/姿势 | `motion.ts`, `poseLayers.ts` | 一次动作管理与待机/基础姿势合成 |
| 渲染循环 | `src/viewer/cubism/renderer.ts` | WebGL 绘制、物理更新、可见网格 hit test |
| 角色与服装发现 | `src-tauri/src/resource_packs.rs` | 角色 ID、模型发现、共享目录、默认选择 |
| 扫描/文件操作 | `src-tauri/src/commands.rs` | 资源扫描、文件选择、复制自定义组合、读取资源 |
| 主题 | `src/theme.ts`, `src-tauri/src/appearance.rs` | 前端动态主题、Rust 文件校验和原生窗口图标 |
| 窗口 | `src-tauri/src/lib.rs`, `commands.rs` | 窗口生命周期、置顶、拖动、尺寸、可见性 |
| 窗口位置记忆 | `src-tauri/src/window_memory.rs`, `window_placement.rs` | 读写位置、屏幕恢复、尺寸相关边界 |
| 浮动圆按钮 | `src/FloatingControls.tsx`, `src-tauri/src/floating_controls.rs` | 原生浮窗里的菜单/关闭/移动按钮 |
| 活页夹和页面动效 | `src/ControlsWindow.tsx`, `BinderNavigation.tsx`, `binder*.ts`, `useBinderMotion.ts` | 面板布局、页面切换和装饰动画 |
| 角色 UI 来源 | `theme/README.md`, `theme/<ID>/source/` | 游戏资源出处、尺寸与制作记录 |
| 角色加入流程 | `characters/README.md`, `scripts/create_character.py`, `scripts/import_game_character.py` | 空包和已有游戏角色导入 |

### Rust 命令速查

原生 invoke 命令在 `src-tauri/src/lib.rs::generate_handler!` 注册，实现在 `commands.rs`，主题和位置命令分别在 `appearance.rs`、`window_memory.rs`：

| 命令 | 用途 |
|---|---|
| `find_startup_model`, `list_models`, `remember_model_character` | 启动模型发现、服装列表、保存已选角色 |
| `scan_model_dir`, `read_package_file`, `read_runtime_file` | 扫描模型/角色资源、读模型包文件、受限读取程序根目录文件 |
| `pick_model_folder`, `pick_audio_file`, `read_audio_preview`, `add_custom_combination`, `open_advanced_editor` | 选模型/音频、预览音频、保存组合、打开高级编辑窗口 |
| `get_theme`, `set_theme` | 读取/切换经过结构和路径验证的磁盘主题 |
| `set_always_on_top`, `resize_pet_window`, `set_click_through` | 原生窗口置顶、人物尺寸和鼠标穿透 |
| `toggle_controls`, `show_floating_controls`, `hide_controls_after_reset`, `close_pet` | 面板/浮动按钮显隐和程序退出 |
| `set_dialogue_visible` | 定位、置顶、显示/隐藏独立台词窗口 |
| `controls_cursor`, `controls_input`, `drag_panel_freely` | 原生鼠标检测、透明窗交互切换和自由拖动 |
| `get_remember_window_position`, `set_remember_window_position` | 读取/修改窗口位置记忆 |

调用文件命令必须保留角色、模型目录边界和扩展名校验。安装模型资源用 `read_package_file`；自定义音频只用 `read_runtime_file` 的程序根目录相对路径。

## 14. 开发、构建与检查

```powershell
# 运行 Vite + Tauri 开发版
.\start-dev.bat
# 或
npm run tauri dev

# 前端/主题生产构建
npm run build

# Rust 原生端类型和命令编译
cargo check --manifest-path src-tauri/Cargo.toml

# 完整桌面程序打包
npm run tauri build
```

`build-exe.bat` 构建 release EXE，不启动程序，并生成完整便携目录 `testbuild/`。脚本将 `src-tauri/target/release/HoloPet.exe`、可选 `.pdb` 及运行时目录 `characters/`、`model/`、`theme/`、`custom/` 放入该目录；构建或资源复制失败时返回失败。移动程序时移动整个 `testbuild/`，不能只移动 EXE。`resource_packs::workspace_root()` 会从 EXE 路径向上寻找包含 `model/` 的目录，因此便携目录可整体移动。`start-dev.bat` 启动开发程序。角色主题在 `predev`/`prebuild` 时生成。开发环境需要 Node.js、Rust 工具链、Windows WebView2；运行发行版本不需要开发工具链。

构建通过不代表已验证视觉或真实游戏资源的正确性。仓库约定由用户做视觉检查；不要自行运行桌面视觉自动化。

测试入口以 `package.json` 为准：

- `npm test`：`node --test tests/`。纯 Node 单元测试，覆盖组合时间轴（插值、按音频时间派发、`stop()` 清理）、窗口尺寸换算、主题动画轨道采样与波浪插值。
- `npm run check`：8 个**无浏览器依赖**的回归检查，几秒跑完，改完代码先跑它：姿势分层（`check_pose_layers`）、视口尺寸（`check_pet_viewport`）、活页夹物理与投影（`check_binder_physics`/`check_binder_projection`）、主题存储（`check_theme_store`）、波浪连续性（`check_wave_continuity`）、内联 UI 媒体（`check_common_ui_media`）、指针拖动（`check_pointer_drag`）。
- `npm run check:live`：需要浏览器和本机 msedge 的检查（真实 MOC3、真实页面的数值断言），部分要求开发版在运行；只断言数值和 DOM，不判外观。
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：Rust 纯逻辑（角色目录隔离、默认模型回退、窗口位置恢复、主题包路径校验）。

## 15. 维护规则

1. 新功能只有一个状态所有者：模型播放状态在 `PetApp`，窗口状态在 Rust，用户页面选择留在对应 UI 组件。
2. 所有文件路径都明确其作用域：服装本地、角色 shared、角色 custom、全局公共 UI 或 theme；绝不默认跨角色回退。
3. 新增持久化字段时，说明作用域、默认值、迁移/缺值行为及清理行为。
4. 新增 Tauri command 要在 `src-tauri/src/lib.rs` 注册，并定义输入/输出数据类型；验证角色 ID、目录边界和文件扩展名。
5. 新增跨窗口交互要更新 `ControlAction` / `ControlState`，保持单一主状态源，并处理异步请求过期和模型切换。
6. 改主题资源或视觉规范时同步 `theme/README.md`；改模型、角色和组合规范时同步 `characters/README.md` 或 `VOICE_COMBINATIONS.md`。
7. 不重命名或删减用户资源、不覆盖 Cubism 二进制、主题源图、语音和自定义数据；导入脚本应可重复执行并拒绝覆盖内容不同的文件。
8. 代码、配置和说明中把已实现行为与将来计划分开。不能把尚未实现或只对某角色验证的行为写成所有角色保证。

## 专项说明

- [多角色资源规范和角色导入记录](characters/README.md)
- [游戏 UI 主题、资源证据和换角色主题步骤](theme/README.md)
- [语音组合数据、来源和游戏 UI 对话框说明](VOICE_COMBINATIONS.md)
- [动作、待机与姿势叠加](GRAPHICS_AND_IDLE.md)
