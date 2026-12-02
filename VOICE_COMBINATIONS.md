# Mio 角色 / 系统语音组合

## 使用

- 控制菜单顶部新增「角色 / 系统语音组合」。先通过上方「组合类别」选择角色语音或系统语音，下方只列出所选类别；选择后立即播放，亦可点击「重播组合」。组合清单、语音、表情在 Mio 服装间共享，动作从当前服装目录匹配。
- 「随机播放」从当前模型所选类别的可用组合中等概率选择一条，超过一条时避开上一条。不自动连续播放，也不按游戏系统事件权重抽取。
- 三种资源先一起读取；音频开始播放后，同步启动单次动作和表情。动作保留末帧并持续叠加待机，语音音量仍为 50%，按主数据 isLipSync 决定是否驱动口型。
- 播放时在人物下方显示原始日文台词，红底白字圆角框。语音结束、停止或重置不会自动清空；下一次发言更新。更换模型才清空。长文可滚动，文字以纯文本渲染。
- 普通语音选择若能对应到组合，也显示该语音台词；未登记的自放音频显示「この音声の原文は登録されていません」，不编造原文。
- 人物窗口固定为 500×910，原来的 500×750 画布保留，下方 160px 留给对话框；不修改人物缩放。控制面板大小不变，新增选项可向下滚动查看。

## 数据与文件

模型：`C:\Users\X917\Documents\Codex\projects\holo_live2d\tools\pet_mio\model\00014_001_full`

- `model/00014/shared/pet-combinations.json` 是 Mio 服装共用的组合数据；组合里的动作按当前服装目录查找，表情与语音则从 `model/00014/shared` 读取。
- 数据来自完整本地主数据库 `tools/holodori-db-jpn-diff`，提交 `bc4d92bf2850614bafe348330b855ae371284bee`。
- 从 CharacterVoice 选取 chr-00014 的完整三元组，连接 LangCharacterVoice_Jpn 原文和标题，并连接 SystemVoice 的界面、事件、权重。系统事件元数据保留在 JSON 中，但桌宠不模拟这些游戏事件。
- 共 107 条组合，其中 42 条在 SystemVoice 被引用，合计使用 105 个不同 WAV。所有动作和表情均在目标模型中实际存在。
- 105 个组合 WAV 从 `voice/output/voice/wav` 复制到 `model/00014/shared/voices`；另有现存语音共同扫描。所有 Mio 服装使用同一语音列表。
- 其余 236 条 Mio CharacterVoice 记录缺少动作或表情等字段，未伪造组合。排除原因记录在 `scripts/mio-combinations-report.json`。

## 启动默认值

每次加载 Mio 服装时，使用共享清单的默认值，并从该服装动作目录解析待机动作：

- `motions/live2d_mot_idle-01_lv01_lp.motion3.json`
- `expressions/live2d_exp_idle-01_00014_000.exp3.json`

它们来自 CharacterMotion 中 Mio 的 INITIAL 项。运行期间仍可手动改待机和表情；组合结束不自动切回默认表情。外部模型若没有共享清单，继续沿用旧的待机记忆逻辑。

## 重建与检查

```powershell
python scripts/prepare_mio_combinations.py
# 自定义模型目录时：
python scripts/prepare_mio_combinations.py --model "目标模型文件夹"

# 先启动 npm run dev，再执行：
node scripts/check_combinations.mjs "模型文件夹"
node scripts/check_pose_layers.mjs
npm run tauri build -- --debug --no-bundle
```

准备脚本不联网，复用本地主数据和已解码音频，检查 WAV 非空、资源存在和已存音频内容一致。运行时也根据当前目录扫描结果过滤缺失资源的组合。

`check_combinations.mjs` 用真实 MOC3、表情、动作和音频运行两个前端页面，只模拟 Tauri 文件/事件通信。验证启动默认、107 条组合、选择联动、过期请求取消、随机播放、结束保留台词和对话框布局，不代替原生窗口的人工试听和观感测试。

## 游戏对话框外观（原始资源版）

已从本地 StreamingAssets/aa 读取 CharacterDetailScreen → Live2DActorSerifView 预制体。
详细证据、图片索引和复现脚本放在 `../button/README.md`。不再用 CSS border-radius 和手绘渐变近似原始对话框。

- `src/GameDialogue.tsx` 按实际文字行数选择游戏原始 1row / 2row / 3row 底图和 outline 图，两层绘制，姓名牌也使用原始图片。
- 采用九宫格绘制，源图 border 与 PPU 来自游戏；0.65 倍逻辑尺寸适配桌宠窗口。像素对齐避免拼接细线。
- 游戏底图原始 alpha 为 0.85；按用户要求桌宠仍为 0.95。Mio 主色使用游戏角色 color4 `#BD1616`。
- 使用游戏原始 `img_chr_motif_icon_default_main_00014` 松树素材；姓名牌显示「ミオ」。
- 运行素材放在 `public/ui/game`，构建时一并嵌入 EXE。没有外部底板、模糊背景。
- 正文使用内置 `TT-RoGSanSrfStdN-Bd`，中文按游戏 TMP 的 fallback 顺序使用 `NotoSansSCTC-ExtraBold`，韩文再使用 `NotoSansKR-Black-Subset`；标题页英文单独使用 `LINESeedSans_A_XBd`。字体均随主题包通过本地 @font-face 加载，无需用户安装或联网。
- 原字体确实存在于另一个本地 AA bundle；先前 font_bundle 中仅有 SDF 资产、没找到字体源文件的结论不代表游戏整体没有原字体。

程序启动及每次成功切换到不同模型后，自动播放一次「プロフィール」组合（兼容标题「プロファイル」），包含当前服装的动作、共享表情、语音和台词；切回之前的模型也会播放。同一路径重复加载不重复触发，加载失败或没有此组合时跳过。待机与 BGM 保持独立运行。

组合类别按现有主数据引用区分：SystemVoice 引用的 42 条为系统语音，其余 65 条完整组合为角色语音。切换类别只切换列表，不打断正在播放的组合；随机只取当前类别，重播按钮仅对当前类别中选中的条目启用。

## 启动音乐和控制框同步

BGM 在模型就绪后预加载，延迟 500ms 开始播放首曲；后续循环/切歌不加间隔。切换模型或退出会取消尚未触发的播放。组合区域放在控制面板最上方。动作、语音选择值统一由主窗口管理，组合真正开始播放后同步动作、表情、语音三个选择框；重复播放相同组合也同步，过期组合不覆盖当前选择。

对话框现在由独立的透明无边框窗口 `dialogue` 渲染（固定500×160），拖动红色框或姓名牌只移动台词窗口。首次出现在人物下方，后续播放不重置拖动位置；复用“记住窗口位置”开关保存/恢复位置。切换模型清空台词时隐藏，跟随人物置顶状态，退出主程序一同关闭。人物画布尺寸保持原值。

台词字号按原游戏正文32:姓名牌24的比例统一：以姓名牌16px为基准，正文为 `16×32÷24=21.333…px`（CSS保留比例公式）。

台词正文 font-weight=400，对齐游戏 SerifText 的 m_fontWeight=400、m_fontStyle=0。字体文件本身为 TT-RoGSanSrfStdN-Bd（B款），不叠加额外粗体；保留全局 font-synthesis:none。

## 控制面板顶部游戏样式

`GameWaveHeader.tsx` 按 `gameHeader.json` 中原始 RoundedPolyline 和4秒逐点动画数据绘制顶部波浪（浏览器移植，不运行Unity shader）。加入原始大松树和游戏主数据两行文本「ホロライブゲーマーズ」「大神ミオ」。原字号26/40按0.6倍显示为15.6/24px，松树104×104按0.6倍显示。详细来源、重建脚本与移植差异见 `../button/HEADER_AND_FONT.md`。

## 完整原版物理

当前编辑后的 Mio 模型曾遗漏物理文件，已恢复原 `00014_001` 的完整43组physics3并接入model3（61个输出，70个引用参数在实际MOC中均存在）。不是只保留眼部子集。眼球小幅游移来自现有idle动作；眨眼后的高光、睫毛、瞳孔回弹来自原版前6组物理。其余头发、衣饰、裙子、尾巴等也使用原始设置。自动眨眼和手动wink的互斥保持现有实现。恢复脚本：`scripts/restore_mio_physics.py`；原件、备份、参数测量和说明：`assets-source/eye-dynamics/`。

## Windows WebView2 启动配置

三个窗口 main / controls / dialogue 共用WebView2环境，`additionalBrowserArgs` 必须保持完全一致，均为 `--autoplay-policy=no-user-gesture-required`。对话窗口遗漏此项会在创建WebView时触发HRESULT 0x8007139F（ERROR_INVALID_STATE），不能靠清缓存或重装物理文件解决。以后新增窗口时也要带同一组参数。


## 2026-11-12 游戏主题控件

控件改为读取 `theme/00014`，主表五色、原始图片、切片参数、角色图案、字体、顶部数据与提取证据均集中保存。完整来源、按钮用法和换角色步骤见 `theme/README.md`。当前Mio资源为00014，跨角色跟随角色配置切换主题，也可单独选择与动态重载。

角色入口外观来自 `CharacterDetailScreen/VoiceContentButton`，在桌宠中包裹原生选择器；不是游戏原生下拉菜单。已按用户截图纠正为灰内底和向右灰箭头。执行药丸含角色底纹，返回类采用取消样式；不再沿用旧手绘边框/统一140%方案。浮动按钮选C1，滑条选D1，菜单内部图标缩小。

模型、面捕、组合播放、语音及待机逻辑不因主题修改而改变。WebView2三个窗口继续统一使用相同 additionalBrowserArgs，保留启动修复。

独立exe验证另外发现早期IPC竞态：内嵌页面可在Tauri setup前调用 `get_remember_window_position`，原 `app.state()` 会panic。`window_memory.rs` 改为首次访问加载真实磁盘配置，setup复用同一个状态；窗口全部恢复前不记录Moved事件，防止初始坐标覆盖已记忆位置。原生窗口图标改从打包默认图标取得，避免硬编码旧红色。

对话窗口的 `parent` 设为 `main`。Tauri在Windows将其建立为人物窗口的owned window，由系统保证始终在人物之上；无需定时抢焦点，也不改变独立拖动的位置。人物最小化时对话框随之隐藏，关闭人物时一并销毁；置顶开关仍保持现有同步逻辑。

按钮文字与预览统一：排版参数集中于 `theme/00014/theme.json` 的 controlTypography/actionMinWidth，取消示例单独宽度和2倍导出。药丸按游戏312×88的0.6倍设最小187.2×52.8，字号19.2、行高24并居中。后续视觉检测交由用户，约定已记录到 pet/AGENTS.md。

2026-11-12：关闭叉号改独立24px（外圆52.8px不变）；顶部波浪改原始轮廓平铺连续向右滚动，去除4秒首尾硬跳和可见右端闭合边。参数、实现边界及纯数值检查见 theme/README.md。


### 撤回波浪平铺与图标定位修正
用户反馈平铺后波浪过大：平铺方案改变了原坐标原点与可见轮廓，已撤回。恢复原8点、原坐标、原半径、厚度及0.6缩放，使用平滑往返相位取代硬重播；单程4秒，完整往返8秒，不再持续单向平铺。原始图形范围不扩大。叉号保持24px、外圆52.8px，图标改绝对定位50%/50%并平移自身一半，避免受到按钮文本布局影响。仅编译和数值检查，视觉由用户确认。


### 最新修正：不透明圆按钮、中心合成及单向波纹
本节覆盖前面的C1半透明和波浪往返说明。用户要求圆按钮完全不透明，底色/描边/图标均alpha=1；描边与图标同为主题circle色槽。`build_theme.py` 将原圆底图与原图标直接合成为528×528资源，先按图标alpha边界裁去空白，再以可见边界居中；菜单25.2px、关闭24px、移动33.6px，外圆52.8px不变。运行时只显示单张图片，避免独立图标层的定位差异。

波浪移除往返相位，恢复原始起始轮廓、坐标原点、圆角、厚度、0.6缩放作为固定底形。沿其轮廓以 x-speed*t 传播小幅波纹（最大上下6 CSS px，波长240px，4秒一周期，速度60px/s），始终向右、不硬重播、不平铺放大。它是桌宠的单向连续动画适配，并非原Unity动画代码；原游戏时间轴数据仍保留作来源。仅进行方向/连续性/位移上限的数值检查与素材alpha边界检查，未做视觉检测。
