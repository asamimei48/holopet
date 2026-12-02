# 多角色资源规范

角色以五位数字为唯一 ID，Mio 为 `00014`。显示名与资源 ID 分开，显示名继续使用「大神ミオ／ミオ」。

```text
characters/
  active.json                       首次启动的角色 {"id":"00014"}
  00014/
    character.json                  姓名、主题、默认服装、开场与换装组合
    touch-map.json                  该角色的部位映射
model/
  00014/
    00014_001_full/                  编辑后的全身模型
    00014_001/                      游戏原版服装
    00014_002/                      每套服装分别保留 moc3、贴图、物理、动作
    00014_003/
    00014_004/
    shared/
      voices/
      expressions/
      music/
      pet-combinations.json
theme/
  active.json                       首次使用的主题；以后使用应用配置记住的主题
  00014/
    theme.json
    assets/
    derived/
    source/
```

`model` 下可以同时放多个角色目录。控制面板「切换角色」选该角色的默认服装，「切换服装」只列当前角色的服装。「刷新角色和服装列表」重新扫描磁盘，无需重新编译。每次真正切到另一个服装，按该角色的 `costumeCombinationIds` 随机播放一句；首次载入及跨角色时播放 `startupCombinationId`。找不到相应组合就跳过，不借用其他角色资源。

跨角色切换会使用 `themeId` 指定的主题；同角色换装保留用户单独选择的主题。程序启动使用上次保存的界面主题；启动角色由 `characters/active.json` 决定。缺少或损坏的角色主题会提示错误并保留当前主题，模型仍可加载。

## 增加角色

从程序根目录运行（编号和姓名替换为实际角色）：

```powershell
python scripts/create_character.py --id 00038 --name "角色名" --short-name "简称"
```

此工具拒绝覆盖已有目录，只创建空骨架、空触摸表和未发布的 `theme.template.json`；不会生成虚构角色模型或复用 Mio 的专属图案。把模型放入 `model/00038/00038_001/` 等服装目录，填写 `characters/00038/character.json`，把该角色共用的语音、表情、BGM、组合放入其 `shared/`。完成真实主题素材后参照 [主题规范](../theme/README.md) 编译主题。

组合清单沿用已有格式；`characterId` 接受 `00038` 或 `chr-00038`，必须匹配当前角色。默认姿势由组合清单 `defaults.motion` 和 `defaults.expression` 定义。动作按相对路径或唯一文件名解析到当前服装，不把另一套服装的动作文件直接套入当前模型。

已有解码语音、主数据及表情后，可生成角色自己的组合：

```powershell
python scripts/prepare_character_combinations.py --character 00038
```

默认以角色配置的 `defaultModel` 校验动作，输出至 `model/00038/shared/`；支持 `--model` 指定校验服装。不会联网或重新下载。旧 `prepare_mio_combinations.py` 只是 `00014` 的兼容入口。

## 触摸与拖动

`touch-map.json` 是数组，例如：

```json
[
  {"id":"face", "name":"脸", "drawableIds":["ArtMesh74"]},
  {"id":"right-hand", "name":"右手", "drawableIds":["ArtMesh154", "ArtMesh155"]}
]
```

不填 `drawableIds` 时将 `id` 本身作为 ArtMesh ID。只命中当前可见且不透明的网格，重叠时按绘制顺序判断。Mio 原有 20 个区域已迁入 `characters/00014/touch-map.json`，原有手、腿、脖子等映射保持。

**没有映射的角色**开箱即可用：所有可见 ArtMesh 都可点击和拖动，点击随机播放该角色「一言1–10」的组合（有自定义触摸组合时优先）。**只要写入任意一条能对上当前模型 ArtMesh 的映射**，整个角色立刻切到严格模式：只有被映射的网格响应点击/拖动，未映射的网格全部失效；这条规则按角色整体生效，不做逐网格混合。映射里引用的网格一个都不存在时视为无效映射，按默认模式处理，避免角色拖不动。

服装可在自身目录放 `touch-map.json` 覆盖角色通用表。新角色未配置映射时按上面的默认规则映射全部可见网格并显示 ArtMesh ID，控制面板会提示当前处于默认模式；不会使用 Mio 的网格 ID 或部位名称。

## 共享范围与发布

共享文件只在同一角色目录内解析，取消全局 `model/shared`。同角色换装且音乐列表相同时 BGM 不重启；跨角色加载自己的音乐列表，无音乐时停止旧角色音乐。UI 通用点击音效和加载三角图片通过 `src/commonUiAssets.ts` 从 `assets-source/common-ui` 内置，所有角色共用；public/sounds、public/loading保留来源副本，不作为运行时路径。

运行 EXE 时保留它旁边的 `characters/`、`model/`、`theme/` 三套目录结构。开发版或当前 `src-tauri/target/release` 里的 EXE 也能向上找到本项目资源根目录。主题资源从磁盘读取；新增角色和完整主题包无需重新编译 EXE。

本次目录迁移前的源码备份为 `.work-backups/multi-character-before.zip`。迁移不修改模型二进制、物理、贴图和动作内容。

## 完整导入现有游戏资源

软件名为 **HoloPet**。从当前 `tools/pet` 运行：

```powershell
python scripts/import_game_character.py --id 00037
```

脚本读取工作空间 `tools/HoloDori/output/<ID>_*`、`tools/holodori-db-jpn-diff`、`old/decrypt/hololive_manifest.json` 及 `voice/output/voice/wav`。只补充下载清单定位的主题、BGM和本地缺少的角色语音，校验下载 MD5；其余复用本地文件。相同文件可重跑，模型或音频有差异时拒绝覆盖，不修改用户编辑的二进制。公共 UI 图/字体及动画布局复用 00014，角色原图不复用。只处理该 ID 的 CharacterVoice 记录，避免串角色。

当前 `00037`（博衣こより）包含4套游戏原模型 `00037_001`–`00037_004`，每套保留原贴图、完整物理、200个动作和12个本地表情；shared 另存一套12个通用表情、296段语音、个人 BGM，以及112个组合（角色70、系统42）。语音294个 asset ID 中，拍照倒计时包含3段，分文件保留。没有动作/表情的语音保留在独立语音选择栏，不编造组合。6条任务记录使用数字占位动作999999/表情70，组合生成器明确排除并在报告记录；其语音仍保留。

00037的003/004服装由HoloDori删去了模型不存在的部分表情参数，其余值与001完全相同。导入脚本逐项确认这种子集关系后共享001的完整参数表；Cubism把模型不存在的参数存为非模型值，不影响网格。本地原表情及model3引用同时保留；如果未来角色出现真正不同的同名表情值，脚本会中止并提示需要服装专属处理。

默认服装001，跨角色/首次加载播放プロフィール，同角色换装从3个 costume-change 组合随机选一；待机与默认表情来自该角色的 CharacterMotion INITIAL 记录。四套服装动作分别读取，组合按当前服装检索，不把文件从别的服装套过来。角色触摸表暂为空，使用其自身可见网格命中拖动，显示实际 ArtMesh ID；命名部位需日后单独映射。

### 已导入 00013（AZKi）

完整导入 `python scripts/import_game_character.py --id 00013`，结果记录于 `characters/00013/import-report.json`。包含 HoloDori 的 `00013_001`、`00013_002`、`00013_003` 三套游戏模型，每套保留原 moc3、纹理、physics、200个动作及13个表情；13个表达式放在本角色 shared，模型自带文件引用不改写。`shared/` 内含243个语音资源ID对应的351段WAV（照片倒计时的3段保留为分段文件）、154条可播放目录记录、个人BGM及103条只关联AZKi资源的角色/系统组合。三套模型均安装从游戏bundle提取并校验MD5的原服装预览图，服装名由主数据及日文语言表生成并进入主题配置。动作与表情默认采用游戏 INITIAL 映射，startup 为プロフィール，换装语音由3个 costume-change 组合随机选择。首次导入使用游戏清单revision 109校验并补齐主题/BGM/缺失语音；后续不会跨角色借用模型或语音。触摸表当前为空，等待以后根据可见网格单独映射。

导入结果在 `00037/import-report.json`；组合排除原因在 `../scripts/00037-combinations-report.json`；主题来源和用法在 `../theme/README.md`。切换角色/主题不需要重新下载或运行导入脚本；开发版重启或点「刷新角色和服装列表」即可发现已落盘的包。保持 `active.json` 的00014默认值，用户自行选择新角色。

### 单独替换游戏个人 BGM

`python scripts/import_character_bgm.py --id 00014 --replace-existing` 可单独导入该角色原版个人BGM，不重跑模型/主题导入。脚本按游戏清单下载并校验 ACB/AWB，解混淆后解码 WAV；确认替换文件有效后，把原音乐移到程序 `.work-backups/bgm-<ID>-<时间>/`，不混入播放列表。原包和解码缓存位于工作空间 `voice/output/bgm/`，完整来源、哈希及旧文件备份位置写入角色 `bgm-source.json`。

00014已替换为 `model/00014/shared/music/bgm_chr_profile_00014.wav`，228秒、48kHz、双声道16bit；原 `0103 - Howling Instrumental.flac` 已备份。同角色所有服装共享新BGM，默认音量15%和连续播放逻辑保持。重启程序使当前播放器读取新列表，无需编译。


## 本轮验证

`npm run build`、`cargo test --lib` 检查前端与原生端构建、角色共享隔离、默认服装选择、动态读取新主题、缺文件／越界路径／不完整配置拒绝。`node scripts/check_theme_store.mjs` 在纯 Node 中检查跨窗口事件乱序、同名图片缓存更新、字体版本、失败保留旧主题；不启动浏览器。`node scripts/check_binder_projection.mjs` 核对原动画矩阵及内页左轴同步。视觉仍全部由用户检查。

## 上次角色记忆（2026-11-13）

程序在已安装模型成功加载后，将角色ID写入用户配置目录 `character-selection.json`，下次启动优先选择该角色的 `defaultModel`。读取与校验逻辑在 `src-tauri/src/resource_packs.rs`，前端在渲染器成功安装模型后调用 `remember_model_character`。未成功加载不覆盖记录，外部模型不覆盖记录；记录无效或角色被移除时仍以 `characters/active.json` 为默认回退。记忆的是角色编号，服装仍使用该角色配置的默认服装；与窗口位置开关和独立主题偏好分别保存。详见 `theme/README.md` 的本次说明。
