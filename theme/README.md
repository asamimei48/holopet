# 游戏 UI 主题包

底纹已由用户明确选择 P2 狼图案（`img_chr_motif_icon_light_main_00014.png`）。

当前成品角色为 `00014`（大神ミオ）和 `00037`（博衣こより），软件名称为 **HoloPet**。主题按五位编号动态读取，入口为 `active.json`，面板可选择主题、重新加载。角色资源规范见 [characters/README.md](../characters/README.md)。
模型加载图标使用固定的 `ui_9030_img_loading_polygon` 三角形作为蒙版，仅其下的 `ui_9030_img_loading_circle` 蓝色圆图旋转，阴影保持固定；原始副本位于 `public/loading`，运行时使用 `assets-source/common-ui` 内置版本（见文末修复记录）。视觉效果由用户检查。
加载圆图为 120×120 px，三角形蒙版居中显示为 88×96 px，保持原资源 240×240 与 176×192 的相对比例，不用 contain 放大蒙版。
旋转速率已按游戏 `VisionMiniLoadingTimeline` 恢复为 1 秒/圈、Linear、无限循环。来源 bundle `873ec632f0f544d98c22bb0e3d50fda4.bundle`，LocalRotateTrack `5880646724217067293`：duration=1、timeScale=1；LocalRotateClip `-2809440563238938851`：z=-360、loopCount=-1、ease=Linear。Unity 的 -360° 对应 CSS 顺时针 +360°。原始提取 JSON 保存在 `tools/button/buttons/loading/source/`。
用户已选择 C1（当前按后续要求改为不透明白色圆按钮）；圆按钮内菜单“三”缩小，外圆保持不变。
药丸按钮已取消旧版的统一 140%、手绘边框和一律红底选择器要求，改用游戏原图片及图层关系。

## 目录和构建

- `00014/theme.json`：当前使用的完整五色表、各用途色槽、字体、底纹、图标、切片参数、布局尺寸、顶部动画数据。
- `00014/character-master.json`：主数据 `Character.json` 的 `chr-00014` 完整原记录。
- `00014/assets/`：原始透明 PNG、两张 Mio 主题图案、日文和中文补字字体。运行时不需要联网或安装字体。
- `00014/derived/`：从原图染色/叠层后生成的 CSS 九宫格；不是重新手绘轮廓。
- `00014/sprite-manifest.json`：资源名称、源 bundle、path ID、border、PPU。
- `00014/controls-evidence.json`、`00014/source/`：控件预制体、顶部及对话框来源、原图案 bundle，供核对。
- `build_theme.py`：可复用的素材编译器。`python theme/build_theme.py 00014`；系统 Python 需要 Pillow。

AZKi 的完整五色主题包、来源校验、角色专属素材和运行时切换细节见本文末尾的「AZKi 主题包（00013）」；模型、语音、表情、动作、组合与 BGM 清单见 [characters/README.md](../characters/README.md#已导入-00013azki)。默认主题仍为 Mio（`active.json` = `00014`）。

开发启动和打包的 `predev` / `prebuild` 自动编译全部已完成的五位数字主题包。Vite 和正式构建保留主题资源作为初始回退；运行时优先由原生端读取 EXE 附近 `theme/<ID>/` 的磁盘资源。新增主题或修改已生成图片与配置后，点击「重新加载主题」即可应用，无需重编译 EXE。

## 原始来源与按钮用法

角色页源 bundle：`9f0d7a014acef78d932202475c37fff4.bundle`，`CharacterDetailScreen`。
这与抽卡的 `CardDetailScreen` 不是同一个预制体。旧候选 B1 已撤回，它曾把角色入口误称为原生选择器，并错误地统一改红/改变箭头朝向。

### 执行与取消药丸

`LiveCostumeView/.../ActionButtonRoot/ChangeCostumeButton` 与 `CancelButton`，组件 `VisionCharacterButton`。
使用 `ui_999_base_r44_9s`、`ui_999_outline_w6_r44_9s`；游戏逻辑高度88，桌宠按0.6倍为52.8px。原文字32，桌宠19.2px；字体本身为B款，不额外合成加粗。

- 普通按钮用 `.pet-btn-sm` / `.pet-btn-xs` / `.pet-btn-action` / `.pet-pin-toggle`，默认白底角色色描边，对应取消/返回样式。
- 执行操作加 `.pet-btn-primary`，或动作播放类 `.play`：角色色底、白描边、白字和角色底纹。
- 随机/重播组合、选模型、播放采用执行样式；重置/停止/返回采用取消样式。桌宠功能分类属于适配，不是声称游戏存在这些同名按钮。
- 底纹来自 `Bg/CharacterMotifIcon`：260×260，x=-30.240005，y=22.574272（Unity向上），旋转-10°，alpha=.25；浏览器按0.6倍并转换坐标方向，裁入按钮。
- `buttonMotif` 选择实际图案文件。原预制体 `_motifIconType=1`，未解出该枚举与资源名的函数映射；两张候选和用户选择单独记录，不能只凭编号宣称匹配。
- 原始阴影 PNG 也保留在 assets；按压时间轴已移植（见后文），通知闪光特效尚未叠加。

### 选择栏外观

对应用户截图 `IMG_5681.PNG` 的 `PortalView/LeftContainer/VoiceContentButton`。
**游戏里是导航入口按钮；桌宠借用外观包住原生 select，并非提取了一个游戏下拉组件。**

外层480×96，底图 `base_r48` 与 `outline_w4_r48`，alpha分别 .85；内层398×72，左移入12，底图 `base_r36`。
角色的语音/衣装入口采用 `color2`；Mio 是 `#575769`。顶部成长入口的红色不是所有入口统一色。
箭头使用原图 `ui_999_ico_chevron`，48×48，灰色 `#62628E`、alpha=.75，按原 RectTransform 旋转后朝右。
桌宠高度57.6、上下与左内边7.2、右留白42、箭头28.8；随控件宽度只拉伸九宫格中心。文字、可选项数量与展开操作保留桌宠功能。
按用户对实际视觉效果的反馈，选择器箭头改为19.2×19.2px（原28.8px的2/3），右边距14.4px以保留原中心位置；仅调整箭头，不改变外框、内框及文字。此尺寸是桌宠适配值。
复用组件 `PillSelect`；不得删掉原生 select、键盘行为、label、disabled。

### 圆形浮动按钮

角色页 `PortalView/LeftContainer/ExpandButton`，原始88×88，使用相同 r44 底图/描边。
原 C1 候选为白底alpha=.85、描边alpha=.45；按后续要求，当前白底、描边和图标都为不透明（alpha=1）。菜单/关闭/移动图标全部使用游戏原 PNG。2026-11-12 根据用户核对，圆按钮描边/图标改用和 pill 相同的 color4（#BD1616），不再用偏浅的 color1。
当前 `circleSize=52.8`；菜单“三”单独 `menuIconSize=25.2`，移动图标 `moveIconSize=33.6`。图标使用 contain，避免把非正方形图片拉变形。
复用 `FloatingControls`；两个按钮现在共同位于独立透明原生窗口 floating（69×133逻辑像素），下方按钮通过原生拖动只移动这两个按钮，方向键每次移动10逻辑像素。移动球不播放按压缩放，避免系统接管拖动后吞掉 pointerup 造成缩小状态卡住；菜单球仍播放原按压动画。菜单仍打开独立原生窗口。每次启动固定放在人物所在屏幕工作区域的右下角，离任务栏/工作区边缘16逻辑像素；忽略旧的 floating 位置记忆，不再根据人物矩形定位。人物缩放/移动不会推走按钮。下方球仍允许临时拖动，重启恢复右下角。

浮窗始终置顶；人物、菜单和对话窗口获得/失去焦点、移动或改变尺寸以及菜单/对话显示时，会用 Windows SetWindowPos(HWND_TOPMOST, SWP_NOACTIVATE)将浮窗提到最前，且不抢键盘焦点。这里不是依赖页面 z-index。与其他窗口共用 WebView2 浏览器启动参数，避免环境参数不一致导致创建失败。

### 声音设置滑条

来源为 `53e01df6ae86b8ad018671bfe090e0bf.bundle` 的 `LiveOptionSlideTab/.../SoundSettingPage/.../ValueCountSlider/Slider`。游戏原尺寸为322×64，背景轨道高7，填充区高12，滑块行程比轨道两端各内缩25；桌宠按0.6比例复刻。滑块使用原图 `ui_999_base_r28_9s`（56×56）、`ui_999_outline_w5_r28_9s`（56×56，原alpha约0.55）和 `ui_999_shadow_b8_a35_r28_9s`（72×72）。轨道为游戏 `RoundBorder` 程序几何，没有独立轨道贴图。

游戏声音设置的 `BgmVolume` 父节点为 680×136，桌宠按 0.6 映射为 408×81.6 的整行容器；单行水平排布左标签、带减号/滑条/加号的控件和右侧只读数值，左右边缘保留约 20px 内距。白色底色 alpha 为 0.75，九宫格浅灰描边复用可见游戏资源 `ui_999_outline_w4_r48_9s`（alpha 0.85，border slice 96）；声音页数值框的 `ui_999_outline_w4_r60_9s` 在 prefab 中 alpha 为 0，不可作为外框使用。音量行不使用通用 `OptionContents` 的 r40 三层卡片。按钮颜色严格区分：减号按钮为白底、主题色轮廓和主题色减号；加号按钮为主题色底、白色轮廓和白色加号，底图/描边/阴影沿用游戏 `r44` 资源。滑块使用 `ui_999_base_r28_9s`、`ui_999_outline_w5_r28_9s`、`ui_999_shadow_b8_a35_r28_9s`。游戏轨道素材本身是通用青蓝色，桌宠填充和滑块描边使用当前角色 `color4`（`colorSlots.accent`），未填充轨道混合主题色与白色。左右标签和值使用相同字号和常规字重，明确取消继承的正文描边；右侧数字只读、不换行，位数增加时自动缩小，不显示禁用的 MinButton/MaxButton 端点文字。原生 range 支持鼠标、触控、键盘和无障碍标签，应用内部音量仍按 0–1 保存。

## 五色表及配色职责

| 主表字段 | Mio 原值 | 当前用途 |
|---|---|---|
| color1 | #DB3131 | 主题保留色 |
| color2 | #575769 | 语音类入口/选择栏内底 |
| color3 | #FFC232 | 主题保留色 |
| color4 | #BD1616 | 执行按钮、取消描边、圆按钮图标/描边、滑条适配、顶部、对话框、应用图标 |
| color5 | #018D39 | 主题保留色 |

`colorSlots` 绑定用途到主表字段，编译器与前端均从 palette 取色。CharacterColorSetter 原始索引和目标组件保留在 controls-evidence；索引1→color2、索引3→color4的使用与主数据/用户截图相符，未反编译 setter 方法本身。

## 以后换角色

1. 使用 `python scripts/create_character.py --id 00038 --name "角色名" --short-name "简称"` 建骨架；不要直接复制其他角色的专属素材。
2. 填写 `theme/<ID>/theme.json` 的身份、完整五色表、`windowIcon`、assetBase、derivedBase、motif、buttonMotif、header.name/grouping，以及 binder.textures 的角色图片名。`windowIcon` 使用游戏正常头像 `img_chr_icon_normal_<ID>.png`，不使用角色标志或纯色方块。
3. 补齐真实角色的挂件、底纹、头像，保留清单 MD5、objectName、Texture2D path ID。公共九宫格、字体和已核对的动画/布局可以复用。
4. 运行 `python theme/build_theme.py <ID>`；面板点击「重新加载主题」。跨角色时自动切换角色配置的 themeId，同角色换装保留手选主题。
5. 原生窗口和任务栏头像跟随当前主题动态更新。EXE 静态图标取 `theme/active.json` 的头像，运行 `python scripts/generate_accent_icons.py` 后重新构建，生成 `src-tauri/icons/character-avatar.ico` 等。切换角色不改变软件名 HoloPet。

本地已有 HoloDori 模型、主数据、清单及语音时，可用 `python scripts/import_game_character.py --id <ID>` 完成导入和构建，详见角色规范。视觉检查由用户完成，不自动生成预览。


## 文字排版统一（2026-11-12）

此前预览按2倍像素导出，底纹示例另有240px宽度，而实际按钮按文字宽度自适应；这会造成图片与程序中的文字大小观感、相对位置不一致。旧预览不再作为像素尺寸参考。

现统一由 `theme.json` 的 `controlTypography` 和 `actionMinWidth` 管理：字体19.2px、行高24px、字重400、左右留白18px；药丸高52.8px、最小宽187.2px（游戏312×88按0.6倍），文字水平/垂直居中。长文字可扩宽，避免裁切。选择栏同字号行高，按游戏入口样式左对齐。浮动圆按钮仍使用其独立尺寸。

预览脚本复用这些实际CSS，不再给示例按钮设240px宽，也不再以2倍像素导出。Windows屏幕缩放仍可改变物理像素尺寸。

用户明确要求：今后所有视觉检测由用户本人完成；此次只核对代码与编译，不自动截图检查。


## 顶部波浪：按 Unity 原时间轴重做（2026-11-12）

有效实现覆盖本文件此前所有关于波浪平铺、往返、固定轮廓和6px小波纹的说明：那些做法都没有复现原动画。

资源来自 `tools/button/header-prefab.json`、`header-timeline.json` 与 `header-animation-summary.json`。原对象为 `CharacterMotifTitleView/WaveBase`，`RoundedPolyline` 有8个顶点，各顶点有独立的 `RoundedPolylineVertexPointTrack`：起止位置按4秒线性插值，clip的 `loopCount=-1`。`PlayableDirector.m_WrapMode=2` 是 `None`，不要与 clip 的无限循环混为一谈。第6点从(560,230)到(2996,939)，第7点从(850,730)到(3189,-399.6)，所以右边缘本来就有很大的形变和位移。每顶点半径、中心anchor(.5,.5)、200单位厚度、8°旋转也来自原预制体。

桌宠每帧仍使用全部8个原始控制点，不删除右侧控制点，也不另造切线替代它们。依据用户确认的游戏构图，将波浪视口向右、向上移动，让右侧尾端留在画面外，显示左侧波纹。`theme.json/headerViewport` 单独保存桌宠适配：offsetX=360 CSS px、offsetY=-50 CSS px（相对原标题高度238×0.6），移除了之前额外的8px下移。它们不是从游戏提取的坐标，原时间轴数据保持原值。

顶部恢复实心填充：复制动态圆角轮廓并在画面外向上闭合，再描画原轮廓；闭合边不描边。这样不会留下粗线条上方的白色空洞。保留统一0.6缩放、200单位线宽、4秒插值和原图层透明度约78%；实心指填满轮廓上方，并非改为不透明。文字与松树位置不跟随波浪视口移动。

`node scripts/check_wave_continuity.mjs` 校验8条原轨道并按60fps采样完整周期，检查右侧两个控制点及线宽范围都在480px面板右侧之外。此检查不代表已验证可见轮廓循环接缝或逐像素还原；游戏专用圆角几何与clip循环解释仍未反编译。视觉由用户验收，不自行截图。

关闭叉号保持24px，圆形按钮52.8px；菜单、关闭、移动图标继续使用不透明预合成游戏原图。

## 设置 ON / OFF 单选项（2026-11-12）

“记住窗口位置”使用 `GameOnOff`，并排显示圆形选项 ON、OFF。ON 发送原有 `rememberPosition: true`，OFF 发送 false；选中状态仍来自主窗口同步，不修改位置保存逻辑。保留原生 radio 的互斥、Tab、方向键和空格操作。

原件来自设置 bundle `53e01df6ae86b8ad018671bfe090e0bf.bundle`，`LiveOptionSlideTab/.../ExpandGuid/Contents/ComboContinue/SimpleRadioButtonGroup/RadioButton_Small`。完整节点与 sprite 来源在 `00014/source/radio-controls.json`。使用 `ui_999_radio_check_on/off` 圆形状态图。用户确认游戏该处没有整项外框，因此不绘制 `ui_999_radio_btn_on/off_frame`；外框原图仅留作来源资料。圆标为28.8px，ON/OFF文字改为24px、行高1.2（28.8px），不用纵向缩放或固定高度裁字；布局参数集中在 `theme.json/radio`。

原通用设置选中图烘焙为青色，主题编译器将青色渐变替换为当前 accent，并保留白色高光、透明度和轮廓；这是 Mio 配色适配，不冒称原图本身就是红色。未选中图保持原样。派生选中图在 derived，打包自动生成并内置。复用：传入 `label`、布尔 `value`、`onChange(enabled)` 即可；每组用独立的 radio name。


### Radio 与滑钮比例修正

移除 radio 整项外框，仅保留圆圈与文字，键盘 focus-visible 提示仍保留。滑钮由30×33.6px改为33.6×33.6px，border-radius=50%，原图 contain 等比显示，避免正方形素材被压成椭圆。波浪和窗口记忆逻辑不变。


模型缩放滑条上限现为400%，下限30%、步长5%、重置150%；人物窗口与拖动区域继续随缩放自适应。


控制菜单设为人物窗口的owned window，并保持alwaysOnTop；每次打开再次置顶。“关闭”按钮放在菜单内容与状态栏之后的最底部，使用现有白底红边药丸样式；图形设置页和加载页底部也提供相同按钮。点击保存窗口位置后退出整个HoloPet。系统标题栏关闭仍只收起菜单。


## 原游戏 UI 动画移植（2026-11-12）

`tools/button/extract_ui_motion.py` 从原 bundle 重新提取，完整原时间轴保存在 `00014/source/button-timeline.json`、`dialogue-timeline.json`，运行配置为 `theme.json/motion`。

- 按钮：`0cedb7f98d2e1ad1e6570b1e3c0e8a21.bundle` 的 VisionMainButtonTimeline。Press 为1→0.85，33.333ms Linear；PressRelease 为0.85→1.1（50ms OutQuad）→0.98（66.667ms InOutSine）→1（66.667ms InOutSine）。作用于实际 button 元素，包括药丸和浮动圆按钮；原生下拉列表与range滑钮不套按钮缩放。未移植MouseOver的另一套轨道，也不叠加旧CSS active缩放。
- 对话：`356ad29a4f74989902c87d0ba433ffc8.bundle` 的 Live2DActorSerifViewTimeline/Open。整体0.9→1.05（133.333ms OutQuad）→0.9（100ms InOutQuad）→1（100ms InOutQuad）；整体alpha在233.333ms内OutQuad从0到1。
- 文字：原轨道 `_delayTime=.02`、`_charDuration=.2`，133.333ms后开始逐字淡入。浏览器按Unicode码点顺序每20ms开始下一个字、每字200ms；长台词延长到最后一个字完成，不按原样例clip的520ms截断。TMP专有字符索引/排版并未运行于浏览器。

`uiMotion.ts` 保留原始片段边界，以240Hz采样Linear/OutQuad/InOutQuad/InOutSine到Web Animations关键帧。按钮长按保持缩小；释放回弹；取消/失焦清理，键盘Enter/空格也支持，禁用按钮不动画。系统减少动态效果时直接显示终态。逻辑点击不等待动画完成。

每次真正开始播放语音时增加dialogue.revision，同一句重播也重新弹出；一般控制状态同步不重播。对话完成后仍留在屏幕上。SpriteBackground使用未受transform影响的clientWidth/clientHeight绘制，避免弹出期间九宫格尺寸失真。

根据用户确认的排版规则：测量内置字体后的自然文字宽度，单行缩框并居中，多行使用窗口最大内容宽度且左对齐。保留左右41.6px内边、窗口左右18px留边、至少128px及姓名牌需要的宽度。尺寸确定后再动画；不通过截断正文决定宽度。2/3行继续使用对应原图。

非视觉验证：`node scripts/check_ui_motion.mjs` 校验提取的原始片段/缓动、真实DOM下按下/松开/禁用按钮、同句重播/状态同步、单行与多行宽度和对齐。不会截图，视觉由用户验收。

## 2026-11-12：按压接缝与波浪颜色核对

- `GameButtonSkins.tsx` 将原始九宫格按控件实际布局宽高预合成单张 PNG，再让按钮整体按原始时间轴缩放。所有切片的目标边界对齐整数纹素，不让 CSS border-image 在分数缩放时分别采样。底纹、外描边、字体尺寸及按压曲线保留。宽高/类名/DPI变化时刷新；缓存同尺寸皮肤。不要按动画中的 getBoundingClientRect 尺寸反复生成。
- `node scripts/check_ui_motion.mjs` 增加实际底图中心纹素检查和 CSS border-image 已移除断言，同时保留按压/释放、禁用、对话重复播放/排版检查；没有截图或视觉验收。
- 波浪原始证据：`00014/source/header-prefab.json` 中 WaveBase 的 RoundedPolyline（pathID=1575338835755892295）m_Color=(40/255,195/255,1,199/255)，即占位蓝 #28C3FF，不透明度约78.0392%。此前文档不能把占位颜色当成 Mio 的最终色。
- 当前程序用 Mio `color4=#BD1616`，`header.opacity=0.7803921699523926`；没有额外降低波浪元素 opacity。它会叠在白色半透明控制面板上，合成后观感会比不透明 pill 浅。预制体的 CharacterMotifTitleView._base 指向波浪，但序列化数据未说明其运行时选择哪个色槽、是否重设 alpha；色槽4是当前移植选择，尚未反编译该方法确认。此次保留波浪颜色/透明度以及已验收的形状位置，不把推测写成游戏运行时事实。

## 2026-11-12：无标题栏的角色活页夹控制窗口

用户参考 `IMG_5691.PNG`，对应角色详情页 PortalView/RightContainer/HistoryBinder，不是普通设置弹窗。控制窗口关闭系统 decorations/shadow，仍为透明独立置顶窗口；不新增右上角关闭按钮。右下角圆球收起/展开，原菜单底部“关闭”继续退出程序。

- `source/binder-prefab.json`：原 bundle `9f0d7a014acef78d932202475c37fff4.bundle` 的 HistoryBinder 子树，包括 RectTransform、活动标记、图层顺序、取色、渐变和滚动条字段。
- `source/binder-sprites.json`：17张原切图及源 bundle、pathID、切片 border、PPU。使用 r72 外底/描边、r60 内框、r56 书脊、书脊渐变、装订环底色/孔/缺口/反光/阴影、闪点图案。
- `source/binder-textures.json` 和 `source/binder-bundles/`：Mio 原始钥匙环、链条、Mio名牌带、角色挂件、角色背景纹理，下载按清单MD5验证。PNG在 assets；运行时不联网。
- `theme/build_binder.py`：从原预制体递归计算 anchor/pivot/旋转/层级。遵循 inactive 标记，所以装订环显示四个（BinderRing1、BinderRing6 原本关闭），不把六个全摆出来。合成37层到 `derived/binder-frame.png`，使用2倍像素保存。环和书脊按原角色 setter 的色槽0映射 color1；挂件保留原画颜色。边框/背景透明度及内框渐变来自原文件：外底 .35、外线 .45、角色背景 .196078，内线渐变 .25/.04/.08；没有额外桌面模糊。
- 桌面适配单独放 `theme.json/binder`：窗口600×740，页面在(108,12)、480×716；装饰按统一 .6 倍，书脊高度伸长到新页面高度减28游戏单位，给现有控制项保留空间。这些桌面尺寸不宣称是截图的原游戏分辨率。
- `ControlsWindow.tsx`：外框和挂件固定，原顶部波浪保留并作为拖动区；仅内部设置列表滚动，保留所有选项。左侧露出的活页夹区域也可拖动。没有系统标题栏，也没有新增关闭按钮。
- 滚动条使用 HistoryBinder 原组件几何：白轨道宽8、灰紫滑块宽12/圆角6，桌面 .6 倍分别为4.8/7.2/3.6px。滑块用截图及Mio主题的color2 #575769；原序列化滑块是运行时换色前的青色。浏览器原生滚动保留滚轮、触控板、拖动和键盘；不再使用系统默认灰色滚动条或按钮。
- 只复用静态挂件外观；挂件点击摆动、背景UV漂移动画以及Unity专用遮罩shader没有完整移植，不宣称逐像素复现全部游戏特效。

刷新提取：`python ../button/prepare_binder_theme.py`（需 UnityPy、已有 toolkit，首次按本地清单下载5个素材）；日常 `python theme/build_theme.py` 或 npm build 自动离线合成（系统 Python 需要 Pillow、NumPy）。换角色时修改 binder.textures 中的资源名、palette、对应提取目标主题目录，重新提取/编译。改窗口尺寸时同步 tauri.conf.json 的 controls 宽高；尺寸适配和游戏证据不要混写。

非视觉检查：`node scripts/check_binder_window.mjs` 验证无标题栏配置、原素材加载、内容宽度/双按钮并排、滚轮与键盘到底、固定拖动区域和无右上角关闭按钮。视觉外观由用户验收，不截图、不自动打开预览。

### 内白框与内容安全边界修正

原实现将 BaseInsideMaskTarget 当作零alpha遮罩跳过，只剩透明外底与很淡的内描边，没有单独的白色内页。现在使用同一原始 r60 九宫格补绘内页，放在角色背景纹理和闪点下面；内页、纹理遮罩和内描边使用统一的24px内缩。内页白色alpha=.65，描边alpha=.85，是依据用户参考图反馈设置的桌面适配值，不冒称为游戏预制体原值。外底alpha=.35保持；38个合成层包含37个原图层和新增的内页底色层。

`binder.content` 统一管理排版：原书脊最右边距页面左沿50.4px，额外留18px，故标题和设置列表left=68.4px，right=40px，底部也保留40px。内容在此区域内排版/裁切，按钮不足以并排时自动换行。更新 `check_binder_window.mjs` 验证标题、列表及按钮不侵入书脊右侧留白；不再强制按钮两列。

波浪没有叠乘“窗口整体透明度”：窗口和容器没有整体opacity，只有背景图自身alpha；波浪元素自身opacity仍为0.78039217。它与白底进行颜色混合，所以白底越明显，波浪观感越浅。本次未改波浪颜色、alpha或动画。

### 等宽内外轮廓、固定标题与滚动渐隐

依据用户的 iPad 屏幕边缘说明，要求的是直边与弯角间距等宽，不是相同圆角半径。外框原r72按.6倍为43.2px；内缩24px后内半径必须为19.2px。内页底色、纹理遮罩、白色描边统一改用游戏同族 r32 / w4_r32 原图（32×.6=19.2），保持两条圆角轮廓的圆心相同。不要再使用内缩24px但半径36px的r60内框。新增素材也已加入提取脚本，刷新主题不会丢失。

波浪容器：上边与内框上边对齐（页面内24px），右边与内框右边对齐（right=24px），左边仍与文字区对齐（left=68.4px，距书脊右端18px）。仅右上角沿内框19.2px弧线裁切。波浪和标题固定在滚动层上方，不随设置滚动；原波浪曲线/速度/透明度保持。

设置视口从波浪底部上移32px开始，与波浪下缘重叠；上下用32px alpha渐变遮罩，只作用于设置视口。视口的padding-block与scroll-padding-block同为32px，让首项和末项在滚动极限时能够完整移出渐隐区域；底边和右边对齐内框（24px内缩），去除旧的额外右侧12px padding。原生滚动条继续工作，也随视口边缘淡出。

`check_binder_window.mjs` 增加原图border/PPU推导的等宽圆角关系、波浪与内框上/右对齐、文字左界、滚动渐隐存在、固定标题无渐隐及最后按钮完整可见的数值检查；未进行视觉截图检查。

### 波浪左右对齐内框、装订环前景、滚动条不渐隐

设置区域右边增加16px留白，content.right=内框24px+留白16px=40px，文字区左边保持68.4px。波浪单独使用内框左右24px边界，顶部仍24px；双上角按内框半径裁切。扩大波浪范围时保持标题和松树图标原屏幕位置，不跟着左移。

原素材合成拆为背景 `binder-frame.png`（框、底板、书脊）与透明前景 `binder-foreground.png`（BinderRingAnchorRoot下的装订环和挂件）。前景位于波浪/列表之上且pointer-events:none，所以波浪从环下经过，仍能拖动和操作。不是把整张半透明框重复叠上去。

渐隐只在 `.pet-controls-content` 内层使用。外层 `.pet-controls-window` 保留原生滚动与完整滚动条、mask:none；内层遮罩的高度随视口、位置随scrollTop同步，确保渐隐始终位于视口上下边缘。首尾padding继续保留32px。滚动条不会再被渐隐。

检查覆盖右侧留白、波浪左右/顶部对齐、前景层级、滚动条外层无mask、内容遮罩跟随滚动，以及最后按钮完整显示。视觉仍由用户验收。

### 面板宽度与滚动条间隔

窗口增宽至660px，页面宽540px，高度及左侧装饰位置保持。设置内容与滚动条之间另加16px padding（binder.content.scrollbarGap），滚动条与内框仍保持16px外侧留白；正常双执行按钮恢复并排。标题区松树图标组左边界对齐下方内容left=68.4px；标题文字距图标组左边72px，保持原组内间距。波浪自身仍左右贴内框，装订环保持前景层。

数值检查增加双按钮同行、标题图标组与菜单左边界一致、内容到滚动条16px间隔。模型部分出屏的位置恢复修复详见 GRAPHICS_AND_IDLE.md，与控制面板宽度独立。

### 活页夹入场动画与拖动挂件（2026-11-12）

已提取并保存 `source/binder-open-timeline.json`（95f60daca01d7f4ec7ba4f27047cfd5d.bundle）及 `source/binder-key-timeline.json`（1588a83628b1574c3309ae26f716af85.bundle），PlayableDirector绑定在 binder-directors.json。可重复运行 `python ../button/extract_binder_motion.py` 更新 binder.motion（注意会重设此节的物理默认参数）。

打开轨道：位移初值+300、相对终值-300，桌面解释为由偏移300回到0，乘.6得到180px滑入；0.4秒OutCubic。根旋转Unity Z=-21.7→0、0.4秒OutQuad，转为CSS+21.7→0；背景Y=20→0、内容Y=60→0，各0.4秒OutCubic；alpha=0→1、0.05秒OutQuad。DOM分别应用根、背景和内容变换，每次show重播。浏览器坐标、没有Unity相机透视与不同面板宽高意味着这是原轨道参数移植，不宣称完整Unity渲染逐像素等同。未复制原声音轨道。

挂件原数据是 LocalRotateTrack，不是已确认的刚体物理。Band/Chain/Motif分别有点击衰减摆动以及1.6666667秒的轻微循环；loopCount=-1、loopType=1。本实现将后者解释为往返循环并保留错峰启动，枚举方法未反编译。原初值enableInitialValue=0，所以由当前基准角度启动，链条原静态4°由素材保持，动画增量扣除4°。原过渡曲线及每段角度记录在 binder.motion，不把自建的物理参数冒称为游戏参数。

`build_binder.py` 将Band、Chain、Motif从前景中拆出，按原Unity矩阵和pivot导出裁切素材 `binder-band/chain/motif.png` 及 `binder-charms.json`；装订环、钥匙金属环仍固定在前景。`BinderCharms.tsx` 把狼挂件嵌在链条节点内，绕实际挂点转动，避免围绕图片中心自转。

`binderPhysics.ts` 是桌面新增的受迫阻尼摆：Tauri `onMoved` 提供原生窗口位置（转换到逻辑像素），位置差分得到速度，50ms滤波后由速度变化计算加速度；240Hz子步积分，重力、阻尼、不同摆长及链条带动的二次加速度。按当前移动实时计算，不是拖动时随机播放一段动画。物理增量叠在原挂件角度上；停下后衰减至零，原轻微循环仍继续。参数集中在 binder.motion.physics。异常瞬移/DPI切换/长帧间隔重置避免甩飞；角度限幅。系统减少动态效果开启时显示静止终态。

`useBinderMotion.ts` 监听专门发给controls的显示/隐藏事件，打开初始化位置、开始RAF，关闭停止RAF/清除物理；不会影响Live2D渲染和语音。异步监听卸载有清理，快速关闭再打开用generation忽略过期位置读取。窗口原生拖动仍保持。

验证：`node scripts/check_binder_physics.mjs` 检查来源轨道、惯性响应、方向对称、停止衰减、60/120fps一致性、限幅与瞬移恢复；`node scripts/check_binder_window.mjs` 模拟原生移动事件检查真实DOM挂件响应、重复打开、隐藏停止，并保留布局/滚动检查。未做视觉截图验收。

### 入场闪帧与挂件左侧裁切修正

波浪画布尺寸修正：`GameWaveHeader.tsx` 的 ResizeObserver 使用 `entry.contentRect`，不能使用 `getBoundingClientRect()`。后者包含父层入场的 Z/Y 旋转，首次测量会把旋转后的外接矩形当作绘图尺寸，动画结束后仍造成波浪压缩/范围错误。保留原波浪顶点、视口偏移、颜色、不透明度及0.6倍比例。DOM回归检查在初始旋转及入场结束后确认画布像素尺寸等于布局尺寸乘DPI。

内框背景动画：`binder-prefab.json` 的 `CharacterBackImage` 上原挂有 `RawImageUvScroll`，速度为 UV x/y 每秒各-0.1；`PatternRawImageSizeFitter` 的纹理单位为256px。抽取时把256×256背景裁成原生纹理，按.6倍导出153.6px重复贴片。CSS background-position每10秒循环(+153.6px,-153.6px)，即视觉向右上约15.36px/s；用圆角内框裁切，不移动边框/内容。纹理alpha沿用原始RawImage颜色alpha=.196078。`build_binder.py` 不再把它烘焙进静态框图，重建时自动输出 `binder-background-tile.png`。

红色活页夹条适配桌面高度：原预制体BinderSpring为732 Unity单位，无法覆盖桌面面板。构建时将其整体素材纵向压合到外框顶沿 `page.y` 与内框底沿 `page.y+page.height-inset` 之间；左右位置及纹理不变。合成时按Unity子级顺序将spring放在背景框图下方，外框和内框图层后绘制，避免红条覆盖两个框。数字检查确认显著红色像素边界约为y=12至704px。

面板 CSS 默认使用入场初值（alpha=0、x=180px、旋转21.7°），避免首次显示时先绘制正面终态。收起时前端先取消动画、重置为透明初态，跨两次 requestAnimationFrame 后调用 `hide_controls_after_reset` 隐藏原生窗口，让窗口仍可绘制时先更新透明帧，避免下次显示复用上次完全展开的画面。原生关闭控制面板同样走这条流程；初始隐藏状态不等待隐藏 WebView 的 RAF。显示事件重新启动入场时间轴。

`binder.swingSpace=160` 为左侧额外透明摆动空间；原生 controls 窗口宽度为820px（660px原面板加160px），高度仍740px。根容器向右偏移160px且 overflow:visible，挂件、内外框、菜单及字号尺寸不变。不要仅改 CSS overflow：原生窗口外的像素仍会被系统裁掉。非视觉检查遍历名牌带、链条及嵌套狼挂件的±40°组合，确认素材四角不越过扩展后的左边界；DOM检查覆盖默认透明、收起后才隐藏、再次打开和原布局。屏幕边缘之外仍属于屏幕裁切，需把面板拖回屏幕内。视觉由用户验收。


### 入场空间与透明区域穿透（2026-11-12）

controls原生窗口为2160×1340；binder保持660×740，左侧160px挂件空间保持，另在上方320px、右侧1340px、底部280px留透明空间。参数为binder.animationSpace，窗口尺寸需与tauri.conf.json同步。2026-11-13按原代码修正内页左侧翻页轴后，数值测得运动边界为x=263.336～2142.865、y=16.970～1316.210，故扩展旧透明窗口以容纳翻页，未缩小动画或改轨道；页面尺寸与内部排版保持。窗口部分出屏时仍受屏幕裁切。

根容器pointer-events:none，真正的圆角页面和红色书脊启用事件，透明边距及挂件不作为拖动区域。页面空白、书脊、标题可拖，按钮和列表仍按自身行为响应。
useControlsHitTest每16ms经controls_cursor取得屏幕鼠标位置，转换为本WebView逻辑坐标后用elementFromPoint判断真实DOM命中；因此包含CSS入场变换与圆角。controls_input根据命中切换原生set_ignore_cursor_events，让空白穿透到其他应用；仅设置CSS pointer-events不能保证跨窗口穿透。全局位置查询能在穿透状态下恢复交互，避免依赖收不到的mouseenter。左键按下期间不切换穿透，防止拖动/滑条中途失去输入；异步轮询串行，组件卸载停止。

检查：DOM透明边距不命中文件夹、页面仍命中、布局/滚动/拖动/动画检查，以及原生Rust编译；视觉仍由用户验收。

当前模型字段改用与搜索动作名称相同的pet-input-search样式（同高度、描边、圆角、字号及内边距），作为readOnly输入框显示模型文件名，aria-label为当前模型。旁边选择模型按钮仍负责更换模型；不加悬停提示。


### 透明窗口自由拖动与对话框命中

controls及dialogue拖动改用drag_panel_freely：按下时保存鼠标屏幕坐标和窗口物理坐标，左键保持期间每8ms按位移更新位置；不调用Windows原生startDragging，不对屏幕上沿做clamp，允许透明窗口边缘进入负坐标。松开鼠标退出，窗口位置仍走原有记忆机制。只开放给controls/dialogue，不影响人物窗口。

对话窗口复用全局鼠标查询/原生穿透，但命中方式为实际SpriteBackground canvas像素alpha>12；正文气泡和姓名牌分别采样，位置按其动画中的显示矩形映射到画布像素。透明角落及周围空白穿透，按住时保持当前输入状态，避免拖拽中途切换。弹出尚未显示时不命中。人物的WebGL画布不能用DOM矩形代替人物轮廓，若后续实现应在drawModel之后读取透明度或按网格/遮罩命中，本次未改人物交互。


### 入场旋转中心修正（2026-11-12）

原动画层现通过`src/binderOpening.ts`计算统一相机投影矩阵：根HistoryBinder pivot=(1,.5)，打开期间ContentBackground和ContentRoot均为(0,.5)。ContentRoot的prefab静态值虽为(.5,.5)，运行时Start回调会改为左侧中心；详见后文原生代码核对。主场景`data.unity3d`中的UICamera为透视相机、FOV 60°；ScreenFrontCanvas为Screen Space Camera，参考Canvas高1080。打开时将源点pivot映射至适配后的页面坐标，按Unity父Z旋转、子平移、两层Y旋转顺序投影。去掉此前CSS容器各自的perspective猜值，框、文字与控件依各自原始父节点保持一致投影。

### Mio ArtMesh 触摸映射（2026-11-12）

`characters/00014/touch-map.json` 保存Mio各部位与ArtMesh ID的映射，`src/touchRegions.ts` 提供通用几何函数。人物窗口按当前变形后的网格三角面做屏幕空间命中检测；显示覆盖层和鼠标命中共用同一投影函数。重叠时按Cubism渲染顺序取最前层。只有命中映射区域才启动人物窗口拖动，同时把该部位同步到控制面板pill状态框。控制面板使用ON/OFF radio开关显示触控网格三角线，网格只画当前可见且不透明度大于0.01的Drawable。隐藏形态不会命中；若同一部位有其他可见形态网格，需把对应ID加入同一部位映射。左手ArtMesh181，右手ArtMesh154；左小腿为ArtMesh16，右小腿为ArtMesh5；脖子为ArtMesh48。网格ID索引在模型设定时预建，确保开启可视化后首帧即可绘制。

人物窗口也复用`drag_panel_freely`自定义物理坐标拖动，不受Windows标题栏拖动的屏幕顶部限制；ArtMesh命中限制保持不变。

人物窗口每16ms按当前Mio触控网格执行原生鼠标穿透切换：映射网格内接收输入用于拖动，其他区域设为click-through；左键按住期间不切换，避免拖动中断。命令复用controls_cursor/controls_input，但main窗口也在允许列表内。

## 三层文件夹边界（原 prefab）

白色内框单独生成 `derived/binder-inner.png`；松树背景、波浪、按钮、文字与滚动条同属 ContentRoot 内容层，按原始60°→0°轨道绕运行时左侧中心展开；外框和星点中框按 ContentBackground 的20°→0°轨道绕左边展开。整体还同时执行21.7°→0°的平面旋转和300游戏单位→0的位移，持续0.4秒。原绑定中位移节点 BinderContentSizeRoot 位于整体旋转父节点内部，因此投影先做子平移、再做父旋转，让平移方向随父旋转变化。不要为消除视觉差异而把两条游戏轨道强行统一。

外框来自 ContentBackground/base（r72）；星点中框来自 ui_999_pattern_glitter + BaseInsideMaskTarget/BaseInsideOutline（r60）；白色内框来自 ContentRoot/ContentBase + ContentOutline（r40，底色 alpha .65、描边 .45）。原 HistoryBinder 为 642×760，BinderContentSizeRoot 宽度减115后为527×760；ContentBase 为464×696，居中。因此在当前0.6缩放下，中框四边距外框7.2px，内框左右18.9px、上下19.2px。桌宠只扩展框的中间区域，保留这些边距及原九宫格圆角。星点中框使用原RectTransform和渐变，不再与内框强制合并。

波浪左右跟随内框、顶部跟随内框上边；标题和下方菜单仍共用左基准；内容左侧继续避让活页条，右侧维持距内框16px，按钮与滚动条之间仍为16px；渐隐只作用内容、不作用滚动条。松树背景继续向右上滚动，活页环保持上层。视觉检查交给用户，不运行截图或浏览器视觉测试。

### 活页本开启动画：按绑定层级重写（2026-11-12）

打开时间轴按原绑定执行：根节点Z -21.7°→0°、子节点X +300→-300 relative，均持续0.4秒；Z为OutQuad，X为OutCubic。取消上一版`presentation.rootZScale=0`和屏幕水平轴平移的适配；原根旋转与子节点透视翻页必须共同参与，不能为了猜测入场方向而删轨道。

`src/binderOpening.ts`先在原prefab坐标中计算子Y旋转、子X平移、父Z旋转、透视投影，再以`A * H * inverse(A)`映射至桌面页面。A把源内容矩形(115,0,527,760)映射到page=(108,12,540,716)，允许横纵独立扩展。`page.x`已经是内容左边缘，不能再加一次`contentX`；打开期间源外框/内页pivot都位于x=115，根pivot位于(642,380)。378.5只是内页prefab静态pivot的位置，不能用于开启动画。`.6`只控制装饰与九宫格素材尺寸，不进入相机焦距或源坐标投影。

`ContentBackground`绑定20°→0°、0.4秒OutCubic，以运行时pivot=(0,.5)旋转；对应外框和星点中框。`ContentRoot`绑定60°→0°、0.4秒OutCubic，同样以运行时pivot=(0,.5)翻页；其组包括内页、松树UV底纹、波浪标题、文字、菜单与滚动条。因此内页与其内容一同翻起和压平，左边缘跟随书脊，右侧保留原60°翻页。装订环属于`BinderRingAnchorRoot`，保持独立前景，不跟外框作Y轴翻转。

`BinderSpringAnchorRoot`是ScaleRoot下独立于ContentBackground的兄弟节点，原Timeline只给它单独alpha，没有20° Y轴旋转。`build_binder.py`现生成`binder-spine.png`，DOM顺序放在背景框下方；红条不合并进`binder-frame.png`，也不套外框Y旋转。

透明度分别绑定：`ContentBackground`、`BinderRingAnchorRoot`、`BinderSpringAnchorRoot`各自0→1、0.05秒OutQuad。桌面继续将红条与框放在同一DOM层序中，但保留其独立旋转/透明度轨道。文字与内页不套统一alpha。命中检测依面板可见状态，关闭时不接收鼠标。

`start-dev.bat`成功运行后不暂停，应用退出时开发终端随Tauri进程结束；只有启动失败才保留窗口显示错误。控制面板底部退出按钮文字为“关闭”，执行原有关闭整个应用的命令。

原时间轴和值来自`source/binder-open-timeline.json`，场景绑定来自`source/binder-directors.json`，静态pivot和父子关系来自`source/binder-prefab.json`，实际打开pivot来自`source/binder-runtime-layout.json`的原生回调证据。CanvasScaler及主场景UICamera则从原游戏`data.unity3d`提取，连同全部场景绑定和静态/运行时pivot区别存于`source/binder-opening-research.json`。UI相机沿本地+Z朝向位于PlaneDistance=100的Canvas；Unity +Y翻页把右侧送向相机(-Z)，换算到CSS viewer-facing深度时必须取反。可离线重建主题数据：`python theme/extract_binder_opening.py`；通常无需重提，`npm run build`消费已保存的原始数据。

### 投影符号与源坐标修正（2026-11-13）

Unity的Y朝上、网页Y朝下，因此Unity -21.7°须对应屏幕+21.7°。上一版虽取了角度负号，矩阵的两个sin项却再次反向，导致实际方向仍错；现使用标准屏幕旋转矩阵。透视公式为`camera + (point-camera)/w`，齐次分子须为`affine + camera*(w-1)`，其中x系数和平移常数都取加号，不能一正一负。

相机偏移与焦距全部保留在源prefab单位：FrontContentRoot的X/Y缩放约.946，Y偏移29.0769在父坐标中，须除以其Y缩放后叠加根Y偏移；X偏移为`-(frontWidth/2 + rootAnchoredX)`，不再乘一次front缩放。深度使用front自身Z缩放1。原始相机运行时赋值的代码尚未反编译，这部分仍以保存的Canvas与主场景UICamera参数为依据。

`node scripts/check_binder_projection.mjs`以独立的Unity Y向上三维顶点计算对照实际CSS矩阵，在3种页面尺寸、401个时间点检查框、内页和装订件，共18045次点投影；另做7218次左边缘与书脊平面的同步检查，并核对配置确实使用原生Start回调pivot，验证末帧归位及透明窗口边界。结果保存到`verification/binder-projection-check.json`。该检查不评价外观，不启动预览或截图；实际视觉由用户验收。内页、波浪、文字、菜单和滚动条仍使用同一个内容平面，不增加独立scale动画或猜测的位移。

### 原生代码核对：打开时临时改变内页锚点（2026-11-13）

用户确认整体进入方向后指出内页左侧缩短。静态prefab无法解释这一行为；进一步静态分析原`GameAssembly.dll`确认`VisionBinderCommonRoot.Awake`注册了打开播放器的两个回调：Start调用`ChangeBinderAnchorToLeftCenter`，End调用`ChangeBinderAnchorToStretchCenter`。时间轴对应0秒和0.4秒。

Start同时把ContentBackground和ContentRoot的anchorMin、anchorMax、pivot设为(0,.5)，并用四次`SetSizeWithCurrentAnchors`保留各自宽高。End把两者恢复为anchorMin=(0,.5)、anchorMax=(1,.5)、pivot=(.5,.5)，仍保留宽高。原生函数地址、回调、常数及反汇编保存在`research/native-binder/`；精简证据保存为`00014/source/binder-runtime-layout.json`。`extract_binder_opening.py`必须消费这份运行时证据，不能再直接使用prefab的中心pivot。桌面动画结束时角度和位移归零，恢复静态锚点对应同一个恒等投影，无需增加补偿scale或第二段动画。

复现方法及工具来源见`research/native-binder/README.md`。只离线读取本地游戏文件，未改写原文件、未启动游戏或查看器。本次仅更正内页打开pivot和容纳动画所需的透明窗口边距；已认可的整体角度、滑入方向、两层翻页角度、时长和缓动均保留。重启`start-dev.bat`让原生窗口尺寸生效，视觉验收由用户完成。


## 多角色与运行时主题（2026-11-13）

角色ID统一五位数字，Mio主题目录由 `mio` 迁为 `00014`。软件产品名为 HoloPet；角色显示姓名来自各自配置。

- `theme/<ID>/theme.json`：完整配置；`id` 与目录ID一致，`characterId` 使用五位角色编号，`name` 为全名，`dialogueName` 为姓名牌简称。`header.name/grouping` 为顶部标题两行字。
- `assets/`：该角色的头像、松树等角色图标／图案、挂件和游戏通用 UI 图，以及内置日文与 CJK 补字字体。`windowIcon` 指向该角色的头像 PNG，例如 Mio 使用 `img_chr_icon_normal_00014.png`。
- `derived/`：已生成的按钮、选择器、ON/OFF、滑条、三层文件夹及挂件图片；必须包含 `binder-charms.json`。同名图被修改后，重新加载会带新版本URL，避免浏览器沿用旧图。
- `source/`：构建所需预制体、sprite border/PPU、动画来源。可复用公共控件和已核对的原游戏开启动画；角色色表、头像、图案、挂件必须使用该角色资源。生成模板不会把 Mio 的图案混入新角色。
- `theme.template.json` 表示未完成的模板，既不编译也不列为可用主题；补齐素材和颜色后改为 `theme.json` 并构建。

制作主题后运行 `python theme/build_theme.py <ID>`；不带参数或传 `--all` 编译全部已完成主题。**修改配色、原图或布局会影响烘焙素材时，先执行此构建，再点「重新加载主题」**。程序重载读取 JSON 和已经生成的图片，不在运行时启动 Python。只改顶点动画、文字或纯运行时配置也可直接重载。

面板「界面主题」可独立切换；「重新加载主题」重新扫描目录，并同时更新所有窗口的图片、字体、主色、标题、姓名牌图案、挂件布局和原生窗口头像。图标及控制窗口尺寸也跟随包变化。人物渲染器不会重建，语音、BGM和身体姿态不会因单独重载主题而重置。跨角色加载成功后自动使用角色配置里的 `themeId`；同角色换装保留当前手选主题。初始启动优先使用应用配置保存的上次主题，未保存时用 `theme/active.json`。

原生端先校验配置形状及必需文件，失败不广播新主题；前端保留已加载主题并显示原因。所有窗口通过 `pet-theme-changed` 和递增 revision 同步，迟到的旧响应不会覆盖新主题。主题图片缓存按完整URL及revision区分，字体也使用每版独立名称。

EXE 自身在资源管理器中的静态图标属于构建产物：默认使用 `theme/active.json` 的头像，`python scripts/generate_accent_icons.py` 后重新构建即可更换；已运行的窗口及任务栏图标则由当前主题 PNG 动态设置。Windows 自身的快捷方式/图标缓存不由主题重新加载管理。

新增角色骨架命令和模型/语音/表情/触摸配置规范见 `characters/README.md`。现有 `00014`、`00037` 成品；未完成的模板不列为可选主题。保留此前已核对的全部文件夹投影轨道、内页左轴、大小和控件排版；视觉检查继续交用户本人。

## 00037 博衣こより主题（2026-11-13）

`00037/character-master.json` 保存原角色主表；主题五色依次为 `#FF95C8`、`#52DFCE`、`#9D6FFF`、`#F461A8`、`#FFBDE1`。沿用现有用途映射：accent/circle/header/dialogue 使用 color4，选择器使用 color2。标题「博衣こより」、简称「こより」、分组「ホロライブ holoX」均取日文主数据。

主题原图共10项：正常头像、Band/Chain/Ring/Wiring、背景底纹、default/light 主图标、main/sub 挂件图。均从 revision 109 游戏清单下载并校验 MD5，提取记录在 `00037/source/character-textures.json`，完整导入来源在 `import-provenance.json`。按钮底纹使用该角色 light 主图标，姓名牌及标题使用 default 主图标，原生头像使用 normal 头像；不会使用 Mio 图案。

`source` 中的公共 prefab、sprite 切片、动画轨道及原生回调证据复用已核对的通用 UI；其中旧角色名只是原始取证上下文。实际角色图片由 `binder.textures` 绑定 `00037` 素材；所有 derived 重新生成。运行时只需此包的 `theme.json`、`assets`、`derived`，无需下载、Python或系统字体。

在控制面板切到 `00037` 自动换主题；也可只在「界面主题」选博衣こより，或改磁盘文件后重新加载。默认启动角色和首次默认主题保持由各自 active.json 指定；已保存主题偏好继续有效。软件、窗口、启动脚本名称为 HoloPet，EXE 为 `HoloPet.exe`，应用 identifier 保持不变以沿用已保存的设置。

### 通用加载图与按钮音效（2026-11-13）

用户报告切换こより后加载图显示破图，普通按钮也无音效。检查确认 public/dist 五项文件完整且一致，未观察当时WebView的失败请求，因此不把窗口位置或文件缺失写成已确认原因。

`assets-source/common-ui/` 保存游戏原版两段音效和加载圆图、三角蒙版、阴影。`src/commonUiAssets.ts` 通过 Vite `?inline` 导入，开发及正式构建均作为 data URL 随模块提供；所有角色使用同一组字节，不依赖主题目录、`/sounds` 或 `/loading` 的根路径请求。public 中留有原始副本供核对。新增主题无需复制通用音效或加载图。

普通按钮打开/点击用 tap，浮球收起用 back；移动手柄保持不播音。音效监听单独以空依赖 effect 注册，主题重载只更新按压动画，不清理音效监听；音频对象保持到播放结束，并输出播放错误。加载图位置、120px外框、88×96三角蒙版、阴影及1秒旋转均保持原样。

`node scripts/check_common_ui_media.mjs` 仅检查构建结果和模拟输入事件：五个内置媒体与游戏原文件逐字节相等，00014→00037→00014后普通按钮/浮球仍各播放一次、无重复监听。另执行前端和原生构建；不启动浏览器、不截图，实际视觉与听感由用户检查。

## 活页夹底栏与空白首页（2026-11-13）

每次通过浮球打开活页夹，正文回到空白首页。固定底栏第一项「ホロメン」进入三列角色选择页（见后文）；第二项使用原游戏书本图标，下方按用户指定写「DATA」，暂未绑定页面；第三项「オプション」使用游戏原设置齿轮，打开此前完整设置页面。切换角色、服装、主题、组合、图形设置等原功能也继续保留在该设置页，关闭程序按钮在设置页底部。切换底栏入口会退出图形设置子页并重置正文滚动位置。

底栏来源是游戏 `67285ea09ec0ae6ddede455811b6421b.bundle` 的 `ScreenCanvas/ScreenRoot/ParkMenuSmartphone/Root/Content/Mask/Footer`，不是重画的药丸。各包 `source/navigation-footer.json` 保存原预制体节点（包括 CanvasGroup）、CharacterColorSetter 和 sprite 的 border/PPU。原 Footer 为 632×144，外部阴影 648×160；按本程序统一 0.6 比例使用，主体 379.2×86.4。背景原本通过 CharacterColorSetter 的 `_colorType=1` 绑定角色 color2，构建时读取当前主题同一色槽。2026-11-13复核补齐：Background/bg 的 CanvasGroup alpha≈0.85；Background/line 的 VisionImage tint 为白色，但同节点 CanvasGroup alpha≈0.35，所以实际描边是半透明白色与底色混合后的淡灰色，并非不透明白色或固定灰色。保留原阴影和两组线／点／菱形分隔装饰。

各主题 `assets/` 新增以下原游戏素材：`ui_999_base_r72_9s`、`ui_999_outline_w6_r72_9s`、`ui_999_shadow_b8_a35_r72_9s`、`ui_999_base_r1_9s`、`ui_999_base_r3_9s`、`ui_999_img_kira_02_wh`、`ui_999_ico_talent`、`ui_999_ico_talent_shadow`、`ui_999_ico_book_open_l`、`ui_999_ico_book_open_l_shadow`、`ui_999_ico_setting`、`ui_999_ico_setting_shadow`（均为 PNG）。书本对应原 Footer/CardButton/layout/ico/Icon，其阴影来自同组 IconShadow；第三项以游戏设置图标和「オプション」替换原 Footer 的组合入口，不保留原通知角标。

2026-11-13修正图标比例：UnityPy 的 sprite.image 只输出 atlas 裁切后的 textureRect。最初直接将这些裁边图铺满72/90单位框，导致图形放大并失去原始位置。现从 SpriteAtlas 的 textureRectOffset 和 Sprite.m_Rect 恢复完整透明画布，图标统一为原256×256，阴影为320×320，再进入原72×72和90×90显示框；依然使用0.6比例43.2/54px，实际可见图形因恢复边距而缩小。偏移按 Unity 左下原点转换成 PNG 左上原点，保留分数坐标进行采样；不按肉眼另猜缩小比例。原始打包尺寸、偏移和恢复坐标记录在 source/navigation-footer.json 的 spritePacking。这里只调整底栏的六张图，不改其他控件素材。

`theme.json.navigation` 集中管理背景、图标、阴影、文案及尺寸。原图标 72×72、阴影 90×90、文字 24、常规字重、文字透明度约 0.85；统一缩放后分别为 43.2、54、14.4。原 VerticalLayoutGroup 的顶部 padding 36、spacing 44、图标占位首选高度 0 继续沿用。原 TMP 自动行高没有直接当作 CSS 行高：桌面端明确用 1.2em（17.28px），再据此计算整组垂直居中，因此 `iconTop=10.56`、`labelTop=58.56` 是此字体适配下的布局结果。

实现位于 `src/BinderNavigation.tsx`。底栏挂在内页相同动画平面，不随正文滚动，也不经过正文渐隐蒙版。正文底部预留底栏高度及间隔；原框架、波浪、标题、挂件与动画矩阵保留。两个入口使用原生 button，沿用全局游戏按压反馈和 tap 音效；动态切换／重载主题同步更新背景色及资源 URL。

重新提取公共素材与证据：`python theme/prepare_navigation.py`（需要原游戏文件及 UnityPy）；构建：`python theme/build_theme.py`，由 `build_navigation.py` 组合 sprite 层生成各主题 `derived/navigation-footer.png`。正常启动和主题重载无需 UnityPy。新角色导入脚本会复制这些公共 `ui_*` 素材与 source JSON，并通过主题模板继承 navigation 配置，随后按新角色 color2 重新构建。navigation.outlineColor、outlineOpacity、backgroundOpacity保存原游戏颜色和透明度；dataIcon、dataShadow、dataLabel管理中间项。原生主题校验要求 navigation 字段、六张图标及阴影、生成背景齐全。

本次只进行源码核对、主题构建、前端编译和原生检查；不生成界面截图、不启动浏览器作视觉判断，实际外观由用户检查。

## 按钮外正文颜色与白描边（2026-11-13）

已核对游戏角色详情预制体 `9f0d7a014acef78d932202475c37fff4.bundle`：`CharacterHistoryListCell/CommonTextView/Text` 的 VisionText 颜色为 RGB≈(0.38576648, 0.38576648, 0.55771130)，对应 `#62628E`，并挂有 `TextOutlineModifier`：`_usePixels=1`、`_pixels=2`、`_color=(1,1,1,1)`。白边来自这个修饰组件，不能只看字体共享材质；共享 SDF 材质的初始 `_OutlineWidth=0` 不代表最终正文没有白边。

设置预制体 `OptionColumnListCell` 的 OptionContents/Label、CategoryHeader/TItle/TitleLabel、CategoryHeader/DescriptionLabel 使用相同灰紫色，alpha 分别为 1、0.75、0.55。面板正文标签和数值统一改用此颜色，标题和辅助说明使用对应透明度；白描边采用上述角色资料正文的样式。设置预制体本身这些标签没有 TextOutlineModifier，属于把已确认的角色资料正文格式应用到本软件设置内容。

两套主题的 `bodyTypography` 保存颜色、透明度、原始描边像素及桌面比例，支持主题切换和重载；新增角色模板会继承公共正文格式。当前按 0.6 比例，白边向外延伸 1.2px。浏览器通过 2.4px CSS stroke 并先画描边后画填充保留外侧白边，这是 CSS 移植，并非直接运行 Unity 的 TMP/SDF 着色器。按钮、选择器、输入框、ON/OFF 控件及当前触摸部位 pill 清除继承描边；顶部白字和对话框不属于这次正文选择范围。字号、字重及布局沿用现有配置。

`python theme/prepare_body_typography.py` 从已提取的角色详情与设置预制体生成配置和各包 `source/body-typography.json`，保留原始文本、修饰组件和设置标签证据。原生主题校验同步要求 `bodyTypography` 形状完整。修改后执行前端与原生编译，不进行视觉检测。

## 三列角色选择页（2026-11-13）

底栏第一项现在打开角色选择页。标题两行只在此页改为游戏语言表 `LangClientCommon_Jpn.json` 的 `229405924548608`「たいせつな仲間たち」和 `229209245245440`「holomem」。共用主级页面标题预制体 `9b06835590780b50ba8197de32524d2b.bundle` 中 Description/Title 的字号为28/48，按0.6比例为16.8/28.8；TMP字重400。仅照搬字号而沿用日文字体是不正确的，英文标题的字体、字距和两行排版修正见下。其余页继续使用当前角色标题；保留已有水平对齐、波浪和文件夹动画。

### 角色选择页标题字体与图标修正（2026-11-13）

英文Title的原fontAsset为`-3598114784701945107`，解析至`b28fe2283e52492d12825063e6e2ea36.bundle`的`LINESeedSans_A_XBd SDF`；其材质也明确为`LINESeedSans_A_XBd SDF_DropShadow`。先前错误使用全局日文字体，英文字形的可见高度和宽度偏大。现在各包内置游戏的`LINESeedSans_A_XBd.ttf`，通过`font.header`及独立`--game-header-font`随主题重载；只影响此页英文Title，不替换正文和日文Description。保持源48×0.6字号而恢复正确字形比例，禁用额外浏览器kerning；TMP characterSpacing=4换算为0.04em。LINE Seed字体自身为ExtraBold，不额外合成加粗。字体faceInfo证据存于`navigation-source/main-header-font.json`及各包`source/character-page.json`。

源Description位于y=25、框高40；TitleArea位于y=65，子Title由左侧居中的自适应单子布局定位。桌面日文行顶15、高24，英文行顶39、行高约38.1312（源faceInfo lineHeight79.44 / pointSize60 ×48×0.6），不再套用角色名的margin和通用1.2行高。浏览器TTF与TMP SDF仍是不同的文字渲染实现，最终外观由用户检查。

左侧改为角色选择页公共`ui_999_ico_talent.png`与对应`_shadow`，不再读取当前角色`motif`。图标104×104、阴影130×130按0.6显示为62.4/78，居中对齐同一个锚点；图标alpha0.85、阴影alpha1。复用`prepare_navigation.py`恢复过原始256/320画布的素材，避免裁切PNG引起比例变化。通用header预制体里保存的music图标是其他页面的默认占位，不作为角色页图标。所有字段由`prepare_character_page.py`生成；原生校验新增headerIcon/headerShadow，入场预加载增加header字体，新角色继续继承此公共规范。

### CJK 字体回退链（2026-11-13）

游戏已提取到的 TMP 字体关系是：正文和绝大多数日文界面引用 `TT-RoGSanSrfStdN-Bd SDF`（path ID `3038818613935047743`）；该资产的 `m_FallbackFontAssetTable` 顺序为 `NotoSansSCTC-ExtraBold SDF`，再为 `NotoSansKR-Black-Subset SDF Fallback`。因此中文和韩文不是另起一套页面字体，而是 TMP 在主字体缺少字形时按此顺序逐字回退。`LINESeedSans_A_XBd SDF` 只含拉丁字符，并回退到 TT-Ro；角色选择页英文标题使用它，标题中的非拉丁字符再回到正文链。

资源包里还存在 `Resource-Han-Rounded-SC-Heavy-Subset` 和 `Resource-Han-Rounded-TC-Heavy-Subset` 两个 Unity `Font`（旧版/非 TMP 字体）以及 `NotoSansKR-Black-Subset` 的独立字体资源。对已提取的界面预制体没有发现 `m_Font`（旧版 Text）或引用 Resource-Han 的证据，因此不能把 Resource-Han 当成这些 TMP 页面实际使用的中文字体。HoloPet 现在内置并按游戏顺序加载 `jp` → `cjk` → `kr`：`TT-RoGSanSrfStdN-Bd.ttf`、`NotoSansSCTC-ExtraBold.ttf`、`NotoSansKR-Black-Subset.ttf`；这只补足 CSS 无法读取 TMP fallback 表的部分，不改变已有正文字号或字重。`prepare_character_page.py` 会同步复制 `kr` 字体，主题切换也预加载该字体。

### ArtMesh 点击的一言行为（临时）

人物窗口中所有已进入 `touch_regions` 映射、并且当前可见的 ArtMesh 都共用同一点击行为：按下并释放且移动距离不超过6px时，从当前已加载的名称为「一言1」到「一言10」的十条组合中随机选择一条，执行现有完整组合流程（动作、表情、语音和对话框）。拖动人物超过6px只移动窗口，不触发语音；没有对应一言资源时不执行任何动作。实现位于 `src/PetApp.tsx`，后续可在此处替换为按身体部位分组的映射。

角色网格数据来自 `7074a66bad169ab95c7b0a2dcaee54eb.bundle`。`CharacterGridListCell` 为176×232；CharacterIconButton为176×176，姓名框176×40、底部锚定，因此姓名框顶端位于单元y=192，头像和姓名框相隔16。Name的VisionText字号28，颜色#62628E，字重400。`CharacterGridList/VisionListView._arrangementOptions` 的 space/otherSpace都是32，paddingStart/End为18/24。桌面统一0.6比例：单元105.6×139.2、头像105.6、姓名16.8、姓名框高24、顶端115.2、间隔19.2、首尾padding10.8/14.4。按用户要求固定三列，整组三列居中，横向间距不随剩余空间拉伸。保留既有正文视口的上下渐隐和滚动条。

头像直接读取每个已安装角色主题里的 windowIcon（`img_chr_icon_normal_<ID>.png`），名字读取该包 dialogueName，即游戏简称；不同服装合并为一个角色，按五位角色ID数值升序排列，不按游戏解锁情况、名字或服装数排列。仅列出当前 model 扫描结果中存在的角色，新增完整角色包刷新列表后自动加入。点击头像沿用 selectCharacter 事件，加载该角色扫描结果里优先排列的默认服装，保留现有跨角色主题切换、BGM与默认组合逻辑；加载期间禁用重复点击。

原 CharacterIconButton/Mask/Border 为 VisionRoundBorder：圆角88、白边6、alpha≈0.85098；桌面以52.8圆角/3.6边宽绘制同一圆形几何。阴影使用原 `ui_999_shadow_b16y8_a35_r88_9s`，PPU/border按原值切片；目标192×191、左偏移-8、顶部0，桌面115.2×114.6、左偏移-4.8。该页姓名原本没有TextOutlineModifier，所以不继承设置页的白描边，也不额外合成加粗。未加入游戏锁定遮罩、通知角标或自创选中边框。

配置集中在各包 `characterPage`，提取脚本为 `python theme/prepare_character_page.py`，证据在 `source/character-page.json`。公共原始资料保存在 `theme/navigation-source`，不是界面截图。新角色主题模板继承 characterPage，导入脚本复制公共ui_*阴影和source证据。原生主题列表同时提供各包简称及经过目录校验的头像路径，并只将这些头像文件加入资源访问范围，避免首次选择其他角色前因主题未激活而无法显示头像。动态重载更新这些路径和布局参数。

功能在 `CharacterSelectPage.tsx`；正文首页仍留白、DATA暂不绑定页面、设置页完整保留。本次执行源码核对、编译和现有非视觉检查，不进行视觉检测。

### 切换主题的入场顺序、触摸和头像弹出（2026-11-13）

修复切换角色先原地变色、随后才跳到开启动画的问题：此前主题 store 先写全局 CSS，useBinderMotion 的普通 effect 才异步重新注册可见事件并重播。现在 store 在写新颜色及发布新快照之前同步通知面板隐藏并复位首帧；动画初始化改用 layout effect，等待新主题图层、CSS背景及两套字体就绪，再从首帧显示。旧revision的异步回调通过generation失效，重复事件/IPC响应不会重复提交同一revision。原生窗口只在目标尺寸实际不同时调整大小，避免同尺寸主题重载触发额外resize。开启动画轨道、方向、矩阵和物理参数保持原值。

`windowDrag.ts`统一人物、对话框、面板标题／书脊以及浮球移动手柄的触摸/笔拖动：捕获Pointer ID，按screen坐标和窗口DPI换算物理位移，合并位置请求并顺序提交。抬起、取消、失去capture或窗口失焦均清理监听；鼠标继续使用原来的自由拖动或浮球原生拖动。触摸/笔按住期间暂停基于鼠标位置的穿透轮询，避免拖动中被VK_LBUTTON的鼠标专用判断中断。面板内容区使用pan-y保留手指滚动；触摸移动面板请拖顶部波浪区或左边书脊。控件关闭WebView默认tap灰色高亮，保留游戏按压动画及键盘focus-visible；人物、对话框和拖动手柄禁止浏览器接管平移，选择器外壳改用click处理，支持触摸抬起后打开。

角色头像增加进入可见区域时的弹出；源码`CharacterGridListPresenter._cellAnimationSetting`明确保存duration≈0.2、showAnimDelay≈0.03、showAnimEase=27，已放入`characterPage.reveal`，提取脚本同步保留Presenter证据。移植使用OutBack缩放及淡入，0.03秒错峰，先等面板可见再播放；滚到下方的新头像按同样规则播放，加载状态更新不重播；主题重载重建时可重新进入。这里移植了可确认的时长和错峰，OutBack默认overshoot=1.70158及scale/alpha组合是浏览器实现，未取得游戏共享原生cell animator的方法体，不宣称与Unity每一帧相同。开启系统减少动态效果时直接显示头像。

非视觉验证包括`node scripts/check_theme_store.mjs`（主题提交前隐藏时序及重复revision）和`node scripts/check_pointer_drag.mjs`（触摸/笔捕获、DPI、原生响应前移动、位置合并、取消释放及鼠标路径）。外观和实际触屏反馈继续由用户本人检查。
## DATA 与 Live 衣装页（2026-11-13，按游戏来源修正）

上一版错误地新做了 DATA 入口样式、使用模型头像作为服装预览、保留了用户要求删除的衣装加成行，并把整张 current_frame 当成四角动画。以上实现已替换；旧段落中声称这些图片和动画来自对应换装页面的描述不准确，以本节记录为准。

已定位角色详情预制体 `9f0d7a014acef78d932202475c37fff4.bundle` 中的 `PortalView/LeftContainer/CostumeContentButton` 及 `LiveCostumeView/RightContainer/LiveCostumeBinder/.../LiveCostumeList`。保留有完整路径、原始整数 path ID 的节点证据于 `tools/button/skins/costume-page-prefab.json`，两套主题的 `source/` 也各有副本。

DATA 入口现在用 `PillNavigate`，与设置页 `PillSelect` 共用 `.pet-select-shell` 的外壳、内底、箭头和尺寸，不再用 `.pet-btn-action` 或自定义伪元素覆盖，避免普通按钮合成器误处理。源480×96、内底398×72、左偏12；沿用设置页0.6比例和中段自适应宽度。图标为 `ui_999_ico_dress`，原48×48；label为「ライブ衣装」，源字号32。右侧计数原74×40、字号26，使用 `ui_999_base_r20_9s`，染色#62628E、alpha0.15，不是白色圆圈。dress/tshirt图标恢复SpriteAtlas透明边距后分别放回原Image框，记录在 `source/costume-icon-packing.json`。箭头完全复用已核对设置选择器的 `ui_999_ico_chevron`，不再使用 change_base/change_outline。

服装预览直接从游戏 Octo 清单 `img_cos_2d_thumb_<服装资源名>` 对应bundle提取原始Texture2D，未渲染Live2D人物，也未用角色头像或成品icon。`scripts/prepare_costume_previews.py` 读取 `process/complete_packages/model_sources.json`，按已确认的模型源资源映射寻找服装图；校验bundle MD5。原PNG、bundle和汇总记录在 `tools/button/skins/`（bundle在 `_bundles/`），每个模型目录安装 `costume-preview.png` 和 `costume-preview.source.json`，记录原始asset名、对象名、MD5、Texture path ID和PNG SHA256。完整角色导入器会用 `--character <ID>` 限定提取新角色，不改写别的角色预览；`theme/prepare_costume_page.py` 再通过 `Costume.json` 的assetId及 `LangCostume_Jpn.json` 的nameLangId为每套模型填入游戏原文服装名，并将公共页面配置更新到所有主题。导入校验会拒绝缺预览图、来源记录或服装名的角色包。新增服装缺少源映射时脚本明确报错，不以头像替代。

按用户要求删除衣装加成效果一行，保留并补齐顶部当前服装的缩略图与名称，列表改为每行四个。原 `CharacterLiveCostumeListCell` 为160×160，桌面96×96；原横距16、纵距24，桌面9.6/14.4；首尾padding32/10，桌面19.2/6。预览RawImage原本铺满单元，前端使用完整原图contain，不做人脸裁切。卡片采用源base_r56、shadow_b8_a15_r44、base_r44、outline_w6_r44及原9-slice/PPU；当前衣装右上角使用源蓝色tshirt角标（#00B2FF、48×48、偏移8）。游戏解锁状态、加成和NEW通知没有本地对应数据，未伪造。

选中框不是 `ui_999_current_frame.png` 的缩放/亮度脉冲。现在按SelectedFrame原188×188框放置四个镜像角，每角包含base、灰紫透明outline影、蓝outline三层，使用 `ui_999_current_base_wh_9s` / `ui_999_current_outline_wh_9s`。色值依次#5FDCF0、#62628E约15%、#2F97FF，尺寸与偏移从各RectTransform读取。实际循环为1.533333秒：OutQuad → InOutCubic → InOutQuad → InOutCubic → InQuad；Unity位移±2单位（桌面±1.2px），四角同时开始。轨道来源是SelectedFrame父timeline `2e6f2654712c07148b02dd64de74dc23.bundle`，子base/outline分别 `c1545bab3f97c5b977c08b813288e630.bundle`、`c9518ede754a276c3957aa6769dd7591.bundle`。源轨道及director绑定保存于skins和主题source。浏览器移植按240Hz采样并保留原clip边界，以Web Animations循环；系统减少动态效果时静态显示。此实现移植已确认的几何和轨道，不宣称直接运行Unity UI代码。

`theme/prepare_costume_page.py` 从原节点生成各主题 `costumePage` 字段、sprite边距和切片信息；`theme/build_costumes.py` 仅按源颜色染色计数底和当前衣装底图，构建生成 `derived/costume-count.png` / `costume-wearing.png`。`build_theme.py` 自动调用，主题动态切换/重载时按当前包读取资源及配置，完整服装缩略图由模型目录提供。新角色继承公共costumePage配置并复制公共ui_*资产，再按自己的模型来源运行预览提取脚本。点击卡片仍使用既有selectModel流程；共享语音/表情、每服装动作、切装语音与BGM逻辑不另改。

重建命令（在pet目录）：

```powershell
python scripts/prepare_costume_previews.py
python theme/prepare_costume_page.py
npm run build
```

新角色使用完整导入命令即可自动完成以上前两步；单独补某角色预览时运行 `python scripts/prepare_costume_previews.py --character 00013`，随后运行 `python theme/prepare_costume_page.py` 更新主题服装名映射。

本次执行前端编译、主题切换非视觉检查、9份预览PNG SHA256与源资源映射检查；不截图、不打开查看器或浏览器做视觉判断，实际外观由用户检查。

## DATA 语音页与游戏分类表（2026-11-13）

DATA 页在换装入口上方新增原版 `VoiceContentButton` 风格的「ボイス」入口：复用麦克风图标、外/内底、数字底、chevron 与原始尺寸及0.6桌面比例。点击进入独立语音列表页。四个分类页签与行卡使用角色主题自己的 `assets/` 原图。未选中语音页签背景保持角色 `color1`；选中态对所有角色统一使用各自调色表的 `color3`，不为单个角色增加映射。Mio 的 `color3` 是黄色 `#FFC232`，Koyori 的 `color3` 是紫色 `#9D6FFF`。全局 accent 和其他控件颜色不受影响。页签 motif 只显示在选中项，并以原页签底图的 alpha 作为遮罩；整排页签绘制在分类分割线上方，选中项再提升到同排页签之上。行卡保留原白色半透明底、描边、阴影、标题字形比例和右侧播放圆钮。点击列表仅播放该条音频和对应日文原文，不触发语音表中的动作或表情字段；播放中的同一条再点停止。主题切换时所有URL、accent、图案随主题刷新。

分类由本地游戏主表 `CharacterVoiceCategory` 定义，排序字段 `order` 为 system=1、member=2、live=3、other=4；日文名称来自 `LangCharacterVoiceCategory_Jpn`。角色语音主表 `CharacterVoice` 的 `characterId` 与 `characterVoiceCategoryId` 关联角色及上述类别；名称和对白分别用 `nameLangId`、`textLangId` 查 `LangCharacterVoice_Jpn`。每条实际音频用 `voiceAssetId` 对应资源清单。`LiveDialogueVoice` 及 `CharacterLiveDialogueVoice` 是另一套 `ライブ` 对话表：每条记录含两名角色的 `CharacterVoice`，按表中顺序播放两段；角色页同时显示 `谁&当前角色` 与 `当前角色&谁` 两个方向。生成目录时将两段原始 WAV 作为 `files` 数组保存，前端顺序加载播放，不拼接、不倒序。原表还存在大量没有 `characterVoiceCategoryId` 的卡牌/演出语音，不自动塞入四类，避免凭 ID 前缀猜分类。当前本地生成结果为 Koyori：system16、member19、live127（含106条双向角色对话）、other2，共164；Mio：system16、member19、live127、other1，共163。游戏显示的「其他」数量可能受解锁进度影响，不为凑数改写主表。

用 `scripts/prepare_voice_catalog.py --character <五位角色ID>` 生成 `model/<ID>/shared/pet-voices.json` 并补齐分类语音及双向 `LiveDialogueVoice` 对话。脚本优先复用已有解码 WAV；缺少时从 `old/decrypt/hololive_manifest.json` 下载 Octo 原始 ACB/AWB，按 MD5 校验、解混淆并解码。每条生成记录都必须有可播放 WAV，否则报错停止；不会静默跳过。对白记录的 `file` 是第一段，`files` 按游戏原顺序保存完整两段，播放完成第一段后自动读取第二段。相同角色导入脚本在复制模型语音后自动重建目录。语音页只播放声音和日文文本，动作和表情字段被有意忽略。

静态游戏 UI 原图由 `theme/prepare_voice_page.py` 从 `tools/button` 安装到每个主题 `assets/`；主题构建会自动重装。卡片源尺寸688×104，0.6比例为412.8×62.4，列表间距16×0.6=9.6；类别页签源176×72，桌面105.6×43.2，四等分并保持4单位源间距。页签位置按 `CharacterVoiceListBinder/.../ContentRoot/VoiceCategorySwitcher` 的 Unity RectTransform 锚点右上、位置(-74,+28)、高度88重放，按0.6比例停靠活页夹外框顶边上方43.2px、向内延伸9.6px，整组右端距活页夹右侧44.4px；按钮本体使用源九宫格 `base_horizontal` 的 38/1/40/39 切片和独立 `frame_horizontal` 的 39/1/39/38 切片，不能用整图拉伸，否则外描边会消失。`Bottom` 采用源高度12的区域：横线高度8、两端圆点14，桌面分别为4.8/8.4px，并挂在页签底边。按钮交互复用 `button-timeline.json`：按下 1→0.85、1/30秒，松开 0.85→1.2（0.05秒 OutQuad）→0.98（0.0667秒 InOutSine）→1（0.0667秒 InOutSine）；前端只移植这组缩放轨道。整组固定在活页夹顶层，不随语音列表滚动。语音入口、页签和列表数据分别实现于 `ControlsApp.tsx`、`VoiceSelectPage.tsx`、`prepare_voice_catalog.py` 与 Rust `scan_model_dir`。视觉检查由用户完成。

播放圆钮的进度图来自原 prefab `CharacterVoiceListCell/StatusView/PlayingView/Outline/Amount`：`Image.Type=Filled`、`FillMethod=Radial360`、`FillOrigin=2`（顶部）、`FillClockwise=1`。桌宠环从正上方顺时针增长；进度按 HTMLAudio 的 `currentTime / duration` 更新，`ended` 事件将末值钳到 1，保证音频结束时填满一圈。不能从左侧起始，也不能用延迟过渡让环落后于声音。

语音页下方原文区域固定在活页夹内页底部，高72px；短文垂直居中，长文在该区域内换行并可用滚轮、触摸或细滚动条浏览，不扩展活页夹高度。正文容器显式接收指针事件，外层装饰保持穿透。

### 换装页四列、当前服装栏、遮罩与选中层级修正（2026-11-13）

补查完整LiveCostumeView节点后，将证据保存到 `tools/button/skins/live-costume-view-prefab.json`，并复制到每套主题source。顶部对应 `Base/LeaderSkillDescription`：宽688、高180，内含160×160当前服装图，文字区左偏176，CostumeName字号36、#62628E、白描边4；统一0.6比例后为412.8×108、96×96、左偏105.6、字号21.6。恢复当前服装图和名称，不恢复用户要求删除的加成效果行。名称从本地游戏 `Costume.json` 的assetId/nameLangId关联 `LangCostume_Jpn.json`，使用每个模型的costume-preview.source.json确认源服装；结果存入costumePage.costumeNames，包含001_full对应原001服装名称。跟随当前实际加载的modelDir更新，不写入占位服装名。下方线/圆点/菱形分隔使用原 `Base/Line` 节点资源和颜色，间距由其RectTransform计算。

预览超出白框的原因是上一版漏移植 `Thumbnail/GraphicMask`：源 `_target=853102913296571525` 指向Base的 `GraphicMaskTarget`，其VisionImage是 `ui_999_base_r44_9s`。build_costumes现在用相同9-slice与PPU生成320×320的 `derived/costume-thumbnail-mask.png`，预览的完整RawImage通过此alpha遮罩裁切，白色outline继续在上层显示。顶部当前服装图也共用此路径；不会通过缩小服装图或给整张卡片裁切来隐藏越界。

四角颜色不正确的原因是上一版以JSON对象存储顺序代替Unity层级绘制顺序。原SelectedFrame.m_Children实际为Outline、Base、Target；Outline/TopLeft/Root的两个同名Image顺序为灰紫阴影、蓝色轮廓。当前提取脚本严格沿m_Children读取，因此先画#62628E26阴影，再画#2F97FF轮廓，最后覆盖#5FDCF0浅青色填充。蓝色sprite自身包含填充区域，不能画到浅青色Base上面。颜色值与动画轨道不另改。

列表costumePage.columns=4。卡片上限仍为源160×160的0.6比例96×96，横纵间隔保持9.6/14.4；网格两侧预留四角框扩展范围，内容视口较窄时四列卡片等比收缩，以免最外侧选中角被正文视口裁掉。标题区、列表、蒙版、角框和资源URL继续跟随主题动态重载。此次只核对源数据、mask像素性质并编译，不进行视觉检查。

顶部当前服装栏及分隔线与下方衣装网格共用相同的最大外宽和两侧角框留白，当前服装图左边缘对齐第一张选择卡片；视口变窄或主题重载时仍共用同一计算，不另写固定左偏移。

### 触摸拖动窗口的位置更新与上次角色记忆（2026-11-13）

本次针对文件夹等原生窗口触摸拖动时的位置跳动修改 `src/windowDrag.ts`，没有修改文件夹开启动画或挂件物理。触摸/笔继续按屏幕坐标差与起始窗口位置计算绝对位置，再按DPI换算；每个显示帧只提交最新坐标，同一个WebView的原生位置写入串行执行，重复的整数位置不重发。新手势会取消上一手势尚未提交的位移，等其已在途的移动完成后才读取新起点，避免旧位移延后拉回窗口。接触点移动不超过6px视为点击，不移动窗口；一旦越过阈值则持续跟随。鼠标保留原有自由拖动路径。

手指抬起后保留最后位置直到原生移动完成，再解除鼠标穿透轮询暂停；取消、失去捕获、失焦和新手势都会清理待提交位置、帧回调与监听。作用范围为文件夹顶部/书脊、人物、对话框和浮球移动手柄；文件夹正文保留触摸滚动。人物点击与拖动的区分也改用屏幕坐标，并记住手势是否曾超出6px，防止窗口移动后本地坐标不变或拖出去又拖回来被误当成点击。

角色成功安装到渲染器后，通过 `remember_model_character` 保存实际角色编号到 Tauri 的 `app_config_dir()/character-selection.json`（当前Windows通常是 `%APPDATA%/com.live2d.desktoppet/character-selection.json`）。下一次 `find_startup_model` 优先加载该角色配置的默认服装；这里只记角色，不新增上次服装记忆。没有记录、记录损坏或角色已移除时，回退 `characters/active.json`，再回退已安装列表首项。外部模型不覆盖已安装角色记录，加载失败不写入记录；保存失败会显示状态提示。角色记忆始终开启，与“记住窗口位置”开关独立；主题仍沿用既有独立偏好及跨角色切换规则，不改写资源包的 active.json。

非视觉验证：`node scripts/check_pointer_drag.mjs` 模拟帧调度、原生位置响应、DPI、负坐标、轻微接触抖动、抬起后末次移动、取消及连续手势；`cargo test --lib` 覆盖角色保存/读取、默认服装优先级、缺失/无效记录回退及外部模型不覆盖。`npm run build` 编译通过。未运行应用做视觉或触屏检查，真实窗口拖动反馈由用户检查。

### 语音页页签外框和贴边位置纠正（2026-11-13）

更正上方早先对语音页签的实现记录：Unity `Sprite.border` 顺序是左/下/右/上，CSS 切片顺序是上/右/下/左。现在依原始 border 值使用九宫格：base CSS slice `39 40 1 38`、frame `38 39 1 39`、gradation `44 40 1 41`；对应桌面边宽均为源像素×0.6。`CharacterColorSetter._colorType=0` 将底图映射到角色`color1`，选中与未选中项均使用此色，保留prefab底图alpha .85。`CharacterMotifSetter._motifIconType=1` 使用角色浅色 motif；原图框160×160、锚点偏移(-34.5135,-16.6735)、旋转-10°、alpha .25，仅选中项显示；按0.6比例显示96×96并保持正方形，不拉伸到页签矩形。底部分隔线取源`VoiceCategorySwitcher/Bottom/Line`，颜色`#62628E`、高度8；实际是一根实线，左右各有14×14的圆点。页签与外框同步跟随 `.pet-binder-content-motion`，挂在内页层并由前景活页夹覆盖。

原 `CharacterVoiceCategoryDynamicContentsSwitcher` 带 `HorizontalLayoutGroup`（LowerRight）和 `ContentSizeFitter`，故 tab 的运行时位置不能直接照抄 prefab 初始 `anchoredPosition`。按四个176宽按钮及4单位间距重算总宽716，并以 VoiceCategorySwitcher 的右上锚点(-74,+28)、高88求得按钮底边在 ContentRoot 顶边下16源单位。适配后使用页面右沿为基准，底线横线中心与按钮底边重合、端点位于横线两端。页签由 `ControlsWindow` 放入内页运动层，确保开合时不再悬浮在固定外框上。

四个分类文字按原 `BinderDynamicContentsSwitcherTabButton/Base/Name` 处理：`VisionText` 面色白，`TextOutlineModifier` 描边色`#62628E`、alpha `0.5490196`、宽3源像素。桌面0.6缩放下使用3.6px CSS居中描边（约1.8px外扩），描边层先绘制再绘制白色字面；参数来源保存在`source/voice-tab-prefab.json`。与设置页普通pill按钮文字的无描边规则分开。

当前完整目录按 `pet-voices.json` 中的 voice 记录数为00014 163条、00037 164条。双人对白每条是一条目录记录，播放时顺序读取两段 WAV，不拆成两条。

### 语音原文位置与播放状态还原（2026-11-13）

语音原文显示在活页夹内页的底部 `Base/ScrollRoot`，不显示在桌宠旁的角色对话框，也不放进语音卡片。源区尺寸688×120，锚定底边42；按0.6比例放在活页底部，字体28、行距42、源预制体固定文字色`#62628E`（不随角色变化），文本左边与语音卡片背景左边对齐并在区域内垂直居中。原文区上方是`Base/Line`：宽688、高16，中心横线612×3，端点6×6，外侧Kira装饰16×16；下方三个96×96主题角色motif的中心间距152。页面显示原文时隐藏桌面端底部导航栏，避免导航按钮覆盖游戏原本的文本区。

语音分类页选中页签的背景比普通状态高11个源单位（桌面6.6px），底边仍与横线相接；切换时保留轻微的高度过渡并提高该页签绘制层级。播放中的语音卡片由游戏 `VisionRepeatImage` 提供整卡波浪：白色纹理透明度0.349、UV横向缩放4、速度-1；停止状态不显示波浪。播放底色按当前角色`color2`着色、透明度0.45，卡片标题白字并用主题色描边。停止态播放钮是64×64白底；播放三角与外描边、播放态底色都由`CharacterColorSetter`类型0映射到角色`color1`（こより为浅粉`#FF95C8`），不能使用深粉`color4`。圆环按游戏的透明中心`ui_999_outline_w4_r32_9s`蒙版绘制。播放态切换至80×80，内部64×64底色同为`color1`、48×48白色音量图标，外圈为80×80轨道和顺时针径向进度。进度填充映射游戏`CharacterColorSetter`类型2，即主题`color3`；音频`timeupdate`以250ms角度过渡平滑采样，不逐帧重渲染整个React状态树。

DATA语音和服装入口严格共用游戏`ContentBase/NumberBase`几何：背景74×40，文字框62×35，26号字，NumberBase相对内层长pill右边保留17单位（桌面10.2px），文字在自身框内居中。两处计数都使用原`TextOutlineModifier`：默认描边色`#62628E`、透明度0.35、3单位描边（桌面1.8px）；不要把数字改成在小胶囊内右对齐，也不要让语音计数相对外层长pill多缩进。实现位于`VoiceSelectPage.tsx`、`ControlsApp.tsx`和`PetApp.css`；新增分割线资源由`prepare_voice_page.py`安装到各主题。视觉验收由用户本人完成。

### 语音行卡圆角、播放钮锚点与入口图标修正（2026-11-13）

按`CharacterVoiceListCell`原预制体恢复源图层：卡片尺寸688×104，Shadow使用源`shadow_btn_r52_9s`、RectTransform扩展16×16并向下偏4单位，CSS阴影框对应桌面外扩左/右4.8、上2.4、下7.2px；九宫格切片按源border120/128/112和PPU200换算。Base与Slash的GraphicMaskTarget都指向`CharacterVoiceListCell/Base`，底板使用`base_r52_9s`九宫格alpha作为圆角mask；Outline使用源`outline_w7_r52_9s`和0.65透明度，移除手写的4.2px白色CSS边框。这样播放波浪与底板具有同一轮廓，避免行卡在播放态露出方角。

Slash源RectTransform锚定行卡中线，Y偏移-200、总高400，故其上沿与行卡中线重合并向下延伸；贴图1600×48，VisionRepeatImage颜色白、alpha0.349、UV横向scale4、speed-1。播放态整张行卡先以角色color2、alpha0.45铺底；波纹上轮廓分隔上下两色，其下方以原白色波纹alpha（0.349）叠在底色上形成较浅色，并连续填满至卡片底边。`build_theme.py`从原波纹PNG派生填充mask：波形轮廓高度保持桌面18px，轮廓下方延展为实心，水平重复和滚动仍沿用原设置。整卡圆角裁切。视觉由用户验收。

控制面板使用统一18px绘制溢出边界：滚动视口向文件夹内页左右各扩展18px，内容盒用等量内缩保持原位置、宽度、按钮尺寸和换行不变。WebView2滚动条可视轨道/滑块留在原来的内页右边界。这样所有页面的按压、弹性和播放状态动画都能进入内页边距而不被滚动视口裁掉；语音列表卡片恢复原宽度。

播放状态容器中心距行卡右边52源单位，即桌面31.2px。停止态64×64容器、40×40播放图标分别为38.4与24px，容器right=12px；播放态80×80容器、48×48音量图标分别为48与28.8px，容器right=7.2px。两种状态的圆心保持同一源锚点；图标固定居中显示，不用额外偏移模拟。

语音与服装入口图标源框均为48×48，按0.6缩放为28.8px，且Unity未启用PreserveAspect。两者共用主题`costumePage.entryIconLeft`、`entryIconSize`和`entryLabelLeft`：CSS内容原点已包含内层pill的7.2px padding，主题局部坐标为12.6px和45.6px。旧语音入口额外右移7.2px，现已统一为主题坐标。视觉验收由用户完成。

### DATA/语音页交互补齐（2026-11-13）

活页夹打开及重新显示时默认落在DATA页。语音原文仅在语音播放期间显示；手动停止或最后一个音频片段结束后清空原文，回到三个角色motif。Line分割线两侧的星星与端点圆点保留预制体的`#62628E`和0.15 alpha，并与分割线中心垂直对齐；桌面坐标为`top:-13.8px`，相对原文框顶边。DATA两条入口保留原始缩放轨道（0.9×1.1 → 1.03×0.97 → 1.0），并以左向右裁罩代替越界的负向平移，避免`overflow-x:hidden`裁掉首帧；九宫格底图的透明边缘由匹配圆角的底色垫片接合。入口Prefab自身没有绑定PlayableDirector；方向以用户对游戏原效果的确认校准，避免把Voice tab timeline误套在入口上。分类页签按对应源`ScaleClip`的非等比弹性比例（0.9×1.1 → 1.1×0.9 → 1.05×0.95 → 1）播放点击回弹。

语音页签选中motif由独立容器承接，并用同一横向tab base的九宫格alpha遮罩裁切；遮罩必须以实际tab矩形为边界，不能缩放到motif图自身。播放按钮图标以64/80源单位圆钮的完整RectTransform为居中框：停止/播放图标框分别40/48源单位，桌面24/28.8px。播放波纹桌面绘制尺寸与定位按前述 CSS 适配执行，不直接套用 Unity RectTransform 的400单位高度。

### 入口与语音播放图标光学校准（2026-11-13）

实测游戏入口麦克风的可见高度约等于标签字高。原RectTransform虽为48×48，但按48px完整绘制后会显著高于32号源字体的字形；故显示尺寸改为麦克风19.2px。衣装PNG源画布包含约19%透明边，按alpha可见高度校正到19.2px时，RectTransform需23.6px。保持图标原中心锚点不变，计算left时补回缩放差值。语音播放/音量图标统一19.2px并置于播放圆钮完整边界盒中心；圆钮、外环和状态切换尺寸不变。

播放/音量图标蒙版必须使用`contain`保留`ui_999_ico_music_play`与`ui_999_ico_volume`原始贴图比例，不可将源图强制拉成正方形。游戏源RectTransform本身是居中锚点；播放三角PNG透明画布内的alpha重心向左（源图重心x≈59.67/160），因此桌面停止态在居中图框上额外向右作2.1px光学校正，圆钮和播放态音量图标不动。所有设置页pill按钮、DATA入口和选择器的文字沿用`TextOutlineModifier`：`#62628E`、alpha0.55、3源像素；按0.6换算为1.8px CSS描边。控件描边规则需放在正文通用清零规则之后，展开的原生option不加描边。

### AZKi 主题包（00013）

已按完整角色导入链路生成`theme/00013`，来源清单revision 109，Unity角色主数据记录及Texture2D path ID/MD5保存在`source/character-master.json`、`source/character-textures.json`与`source/import-provenance.json`。五色为color1 `#F081A3`、color2 `#634C59`、color3 `#87D996`、color4 `#FA598A`、color5 `#EA51AB`；用途槽、五色相关控件、动态窗口头像、wave/header、motif、挂件、按钮纹理和派生底栏均按当前角色加载。公共UI几何/字体/动画继承已核对的00014资源，角色头像、底纹和钥匙挂件使用AZKi原图，不复制Mio/Koyori专属美术。当前默认服装为001，available clothing为001–003，触摸部位映射仍为空；角色默认清单和模型/语音/BGM边界参见`characters/README.md`中的00013导入记录。
