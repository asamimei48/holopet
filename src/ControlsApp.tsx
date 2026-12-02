import { PillNavigate, PillSelect } from './PillSelect';
import { GameSlider } from './GameSlider';
import { GameOnOff } from './GameOnOff';
import { useEffect, useState } from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { CONTROL_ACTION, CONTROL_STATE, CONTROL_VISIBILITY, DEFAULT_SCALE, usePetEvent, type ControlAction, type ControlState } from './petControls';
import './PetApp.css';
import { useTheme, switchTheme } from './theme';
import { GraphicsPanel } from './GraphicsPanel';
import { ControlsWindow } from './ControlsWindow';
import { combinationsInScope, type CombinationScope } from './combinations';
import { VolumeRow } from './VolumeRow';
import { BinderNavigation, type BinderPage } from './BinderNavigation';
import { CharacterSelectPage, characterChoices } from './CharacterSelectPage';
import { CostumeSelectPage, costumeSkinStyle } from './CostumeSelectPage';
import { VoiceBinderTranscript, VoiceCategoryTabs, VoiceSelectPage } from './VoiceSelectPage';
import { themeAsset } from './theme';

const BROWSE_MODEL = '__browse_model__';
const EXTERNAL_MODEL = '__external_model__';

export function ControlsApp() {
  const appearance = useTheme();
  const [themeBusy, setThemeBusy] = useState(false);
  const changeTheme = async (id: string) => {
    setThemeBusy(true);
    try { await switchTheme(id); setError(''); }
    catch (reason) { setError(String(reason)); }
    finally { setThemeBusy(false); }
  };
  const [state, setState] = useState<ControlState | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState<BinderPage>('data');
  const [voiceCategory, setVoiceCategory] = useState('');
  const [settingsCategory, setSettingsCategory] = useState('sound');
  const [customVoicePath, setCustomVoicePath] = useState('');
  const [customVoiceText, setCustomVoiceText] = useState('');
  const [customMotion, setCustomMotion] = useState('');
  const [customExpression, setCustomExpression] = useState('');
  const [customBusy, setCustomBusy] = useState(false);
  usePetEvent<boolean>(CONTROL_VISIBILITY, visible => {
    if (visible) { setPage('data'); setSettingsCategory('sound'); }
  });
  const navigation = <BinderNavigation page={page} onChange={next => setPage(next)} />;
  const voiceGroups = state?.characterVoices || [];
  useEffect(() => {
    if (!voiceGroups.some(group => group.id === voiceCategory)) setVoiceCategory(voiceGroups[0]?.id || '');
  }, [voiceGroups, voiceCategory]);
  useEffect(() => {
    setCustomVoicePath('');
    setCustomVoiceText('');
    setCustomMotion('');
    setCustomExpression('');
  }, [state?.modelDir]);
  const voiceTabs = page === 'voices' ? <>
    <VoiceCategoryTabs groups={voiceGroups} category={voiceCategory} onCategoryChange={setVoiceCategory} />
    <VoiceBinderTranscript text={state?.voicePageText?.text || ''} />
  </> : undefined;
  const settingsTabs = page === 'settings' ? <VoiceCategoryTabs
    groups={[
      { id: 'sound', name: '声音', order: 1, voices: [] },
      { id: 'graphics', name: '图形', order: 2, voices: [] },
      { id: 'character', name: '角色', order: 3, voices: [] },
      { id: 'combination', name: '组合', order: 4, voices: [] },
    ]}
    category={settingsCategory} onCategoryChange={setSettingsCategory} /> : undefined;
  const exitButton = <button className="pet-btn-action pet-exit-button" aria-label="关闭"
    onClick={() => {
      void invoke('close_pet').catch(err => setError(`关闭失败: ${String(err)}`));
    }}>关闭</button>;
  const send = async (action: ControlAction) => {
    try { await emitTo('main', CONTROL_ACTION, action); setError(''); }
    catch (err) { setError(`操作失败: ${String(err)}`); }
  };
  usePetEvent<ControlState>(CONTROL_STATE, setState, () => send({ type: 'sync' }));
  if (!state) return <ControlsWindow onError={setError} footer={navigation} pageKey={page} characterPage={page === 'characters'} topContent={voiceTabs}>
    {page === 'settings' && <>{error || '正在连接桌宠…'}<div className="pet-controls-footer">{exitButton}</div></>}
  </ControlsWindow>;
  const { selectedMotion, selectedVoice } = state;
  const characters = characterChoices(state.availableModels);
  const costumes = state.availableModels.filter(model => model.character_id === state.character?.id)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const configuredEntryIconSize = appearance.config.costumePage.entryIconSize;
  const voiceIconSize = 19.2;
  const costumeIconSize = 23.6;
  const voiceIconLeft = appearance.config.costumePage.entryIconLeft + (configuredEntryIconSize - voiceIconSize) / 2;
  const costumeIconLeft = appearance.config.costumePage.entryIconLeft + (configuredEntryIconSize - costumeIconSize) / 2;
  const filtered = state.motions.filter(m => m.name.toLowerCase().includes(search.toLowerCase()));
  const scopedCombinations = combinationsInScope(state.combinations, state.combinationScope);
  const selectedCombination = scopedCombinations.some(c => c.id === state.combination) ? state.combination : '';
  const customVoiceName = customVoicePath.split(/[\\/]/).pop() || '';
  const pickCustomVoice = async () => {
    try {
      const picked = await invoke<string | null>('pick_audio_file');
      if (picked) setCustomVoicePath(picked);
    } catch (reason) { setError(`选择语音失败: ${String(reason)}`); }
  };
  const addCustomCombination = async () => {
    if (!state.character?.id || !customVoicePath || !customVoiceText.trim() || !customMotion || !customExpression) {
      setError('请选择动作、表情和语音文件，并填写语音原文');
      return;
    }
    setCustomBusy(true);
    try {
      const combination = await invoke<ControlState['combinations'][number]>('add_custom_combination', {
        input: {
          characterId: state.character.id,
          modelDir: state.modelDir,
          sourcePath: customVoicePath,
          text: customVoiceText.trim(),
          motion: customMotion,
          expression: customExpression,
        },
      });
      await send({ type: 'customCombinationAdded', combination });
      setCustomVoicePath(''); setCustomVoiceText(''); setCustomMotion(''); setCustomExpression(''); setError('');
    } catch (reason) { setError(`新增自定义组合失败: ${String(reason)}`); }
    finally { setCustomBusy(false); }
  };
  const openAdvancedEditor = async () => {
    try { await invoke('open_advanced_editor'); setError(''); }
    catch (reason) { setError(`打开高级编辑器失败: ${String(reason)}`); }
  };
  return (
    <ControlsWindow onError={setError} footer={navigation} pageKey={`${page}-${settingsCategory}`} characterPage={page === 'characters'} topContent={voiceTabs || settingsTabs}
      onBack={page === 'voices' || page === 'costumes' ? () => setPage('data') : undefined}>
      {page === 'characters' && <>
        {characters.length === 0 ? (
          <div className="pet-controls-empty">
            <p className="pet-setting-note">尚未导入任何角色。请先运行独立角色导入工具（importer\start-importer.bat 或 HoloPetImporter.exe）导入角色，完成后点击下方按钮刷新。</p>
            <button type="button" className="pet-btn-action" onClick={() => void send({ type: 'refreshModels' })}>重新扫描角色</button>
          </div>
        ) : (
          <CharacterSelectPage models={state.availableModels} selected={state.character?.id} busy={state.isModelLoading}
            onSelect={id => void send({ type: 'selectCharacter', id })} />
        )}
        {error && <p className="pet-setting-note" role="alert">{error}</p>}
      </>}
      {page === 'data' && <section className="pet-data-page" aria-label="DATA">
        <PillNavigate className="pet-costume-entry pet-voice-entry"
          disabled={!state.characterVoices.some(group => group.voices.length)} onClick={() => setPage('voices')}>
          <span className="pet-costume-entry-icon" aria-hidden="true" style={{
            left: voiceIconLeft,
            width: voiceIconSize,
            height: voiceIconSize,
          }}>
            <img src={themeAsset('ui_999_ico_mic.png')} alt="" draggable={false} />
          </span>
          <span className="pet-costume-entry-label" style={{
            left: appearance.config.costumePage.entryLabelLeft, fontSize: 19.2,
          }}>ボイス</span>
          <span className="pet-costume-count pet-voice-count" style={{ width: 44.4, height: 24, fontSize: 15.6 }}>
            <span className="pet-costume-skin" aria-hidden="true" style={costumeSkinStyle(appearance.config.costumePage, 'count')} />
            {state.characterVoices.reduce((sum, group) => sum + group.voices.length, 0)}
          </span>
        </PillNavigate>
        <PillNavigate className="pet-costume-entry"
          disabled={!costumes.length} onClick={() => setPage('costumes')}>
          <span className="pet-costume-entry-icon" aria-hidden="true" style={{
            left: costumeIconLeft,
            width: costumeIconSize, height: costumeIconSize,
          }}>
            <img src={themeAsset('ui_999_ico_dress.png')} alt="" draggable={false} />
          </span>
          <span className="pet-costume-entry-label" style={{ left: appearance.config.costumePage.entryLabelLeft }}>ライブ衣装</span>
          <span className="pet-costume-count" style={{ width: appearance.config.costumePage.countWidth,
            height: appearance.config.costumePage.countHeight, fontSize: appearance.config.costumePage.countFontSize }}>
            <span className="pet-costume-skin" aria-hidden="true" style={costumeSkinStyle(appearance.config.costumePage, 'count')} />
            {costumes.length}
          </span>
        </PillNavigate>
      </section>}
      {page === 'voices' && <VoiceSelectPage groups={state.characterVoices} category={voiceCategory} selectedVoice={state.selectedVoice}
        playing={state.isVoicePlaying} voiceProgress={state.voiceProgress}
        onPlay={(file, files, text) => void send({ type: 'playVoice', file, files, text, display: 'binder' })}
        onStop={() => void send({ type: 'stopVoice' })} />}
      {page === 'costumes' && <>
        <CostumeSelectPage models={costumes} currentDirectory={state.modelDir} busy={state.isModelLoading}
          onSelect={directory => void send({ type: 'selectModel', directory })} />
        {error && <p className="pet-setting-note" role="alert">{error}</p>}
      </>}
      {page === 'settings' && <>
        {settingsCategory === 'sound' && <div className="pet-controls-panel">
          <div className="pet-volume-list">
            <VolumeRow label="系统" value={state.masterVolume}
              onChange={value => void send({ type: 'masterVolume', value })} />
            <VolumeRow label="BGM" value={state.bgmVolume}
              onChange={value => void send({ type: 'bgmVolume', value })} />
            <VolumeRow label="语音" value={state.voiceVolume}
              onChange={value => void send({ type: 'voiceVolume', value })} />
          </div>
          <p className="pet-setting-note">{state.bgmError || (state.bgmTrack ? `${state.bgmCustom ? '自定义 BGM' : 'BGM'}：${state.bgmTrack}` : 'music 文件夹没有音乐或正在加载')}</p>
          {!state.bgmBuiltin && (
            <button className="pet-btn-action" type="button" disabled={state.isModelLoading}
              onClick={() => void send({ type: 'importBgm' })}>
              {state.bgmCustom ? '替换自定义 BGM' : '导入自定义 BGM'}
            </button>
          )}
          {state.bgmCustom && <p className="pet-setting-note">自定义 BGM 存放在 custom 文件夹，每个角色只保留一个文件；自带 BGM 已做降音量处理，因此导入音乐默认按一半音量播放。</p>}
        </div>}
        {settingsCategory === 'graphics' && <div className="pet-controls-panel">
          <GraphicsPanel state={state} showBack={false} onBack={() => {}}
            onChange={patch => void send({ type: 'graphics', patch })} />
          <div className="pet-row-slider">
            <span className="pet-slider-label">缩放: {Math.round(state.scale * 25)}%</span>
            <GameSlider aria-label="模型缩放" min="2" max="8" step="0.04" value={state.scale}
              onChange={e => void send({ type: 'scale', value: Number(e.target.value) })} />
            <button className="pet-btn-xs" onClick={() => void send({ type: 'scale', value: DEFAULT_SCALE })}>重置</button>
          </div>
        </div>}
        {settingsCategory === 'character' && <div className="pet-controls-panel">
          <label className="pet-setting-row">切换角色
            <PillSelect aria-label="切换角色" value={state.character?.id || ''}
              onChange={event => void send({ type: 'selectCharacter', id: event.target.value })}>
              {!characters.some(item => item.character_id === state.character?.id) && <option value={state.character?.id || ''}>{state.character?.name || '外部模型'}</option>}
              {characters.map(item => <option key={item.character_id} value={item.character_id}>{item.character_id} · {item.character_name}</option>)}
            </PillSelect>
          </label>
          <button className="pet-btn-action" onClick={() => void send({ type: 'refreshModels' })}>刷新角色和服装列表</button>
          <label className="pet-setting-row">界面主题
            <PillSelect aria-label="界面主题" value={appearance.id} disabled={themeBusy}
              onChange={event => void changeTheme(event.target.value)}>
              {appearance.available.map(item => <option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}
            </PillSelect>
          </label>
          <button className="pet-btn-action" disabled={themeBusy} onClick={() => void changeTheme(appearance.id)}>重新加载主题</button>
          {appearance.error && <p role="alert" className="pet-setting-note">{appearance.error}</p>}
          <label className="pet-setting-row">切换服装
            <PillSelect aria-label="切换服装" value={state.availableModels.some(model => model.directory === state.modelDir) ? state.modelDir : EXTERNAL_MODEL}
              onChange={event => {
                const directory = event.target.value;
                if (directory === BROWSE_MODEL) void send({ type: 'pick' });
                else void send({ type: 'selectModel', directory });
              }}>
              {costumes.map(model => <option key={model.directory} value={model.directory}>{model.label}</option>)}
              {!state.availableModels.some(model => model.directory === state.modelDir) &&
                <option value={EXTERNAL_MODEL}>{state.modelJson.replace(/\.model3\.json$/i, '')}（外部模型）</option>}
              <option value={BROWSE_MODEL}>从文件夹选择…</option>
            </PillSelect>
          </label>
          <section className="pet-touch-section" aria-label="角色触摸映射">
            <div className="pet-btn-xs pet-touch-current" role="status" aria-live="polite">当前点击：{state.clickedPart || '尚未点击'}</div>
            {!state.hasTouchMap && <p className="pet-setting-note">未配置部位映射：角色的所有可见网格都可以点击和拖动，点击随机播放「一言1–10」组合；一旦添加任意部位映射，未映射的网格将不再响应，只保留已映射部位。</p>}
            <div className="pet-setting-row">显示触控网格
              <GameOnOff label="显示触控网格" value={state.showTouchMeshes}
                onChange={enabled => void send({ type: 'touchMeshOverlay', enabled })} />
            </div>
          </section>
          <div className="pet-setting-row">记住窗口位置
            <GameOnOff label="记住窗口位置" value={state.rememberWindowPosition}
              onChange={enabled => void send({ type: 'rememberPosition', enabled })} />
          </div>
          <label className="pet-setting-row">默认待机动画
            <PillSelect aria-label="默认待机动画" value={state.idleMotion}
              onChange={e => void send({ type: 'idle', file: e.target.value })}>
              <option value="">不播放待机动画</option>
              {state.motions.map(m => <option key={m.file} value={m.file}>{m.name}</option>)}
            </PillSelect>
          </label>
          <p className="pet-setting-note">动作单次播放后保留身体姿势，继续叠加待机；重置恢复默认姿势。</p>
          <input className="pet-input-search" placeholder="搜索动作名称…" aria-label="搜索动作"
            value={search} onChange={e => setSearch(e.target.value)} />
          <PillSelect aria-label="动作" value={selectedMotion}
            onChange={e => void send({ type: 'selectMotion', file: e.target.value })}>
            {!filtered.some(m => m.file === selectedMotion) && <option value={selectedMotion} disabled>
              {state.motions.find(m => m.file === selectedMotion)?.name || '暂无动作'}
            </option>}
            {filtered.map(m => <option key={m.file} value={m.file}>{m.name}</option>)}
          </PillSelect>
          <div className="pet-btn-group">
            <button className="pet-btn-action play" disabled={!selectedMotion}
              onClick={() => void send({ type: 'play', file: selectedMotion })}>播放</button>
            <button className="pet-btn-action stop" onClick={() => void send({ type: 'reset' })}>重置</button>
          </div>
          <div className="pet-voice-section">
            <div className="pet-section-label">模型语音（voices）</div>
            <PillSelect aria-label="模型语音" value={selectedVoice}
              onChange={e => void send({ type: 'selectVoice', file: e.target.value })}>
              <option value="">{state.voices.length ? '选择语音' : 'voices 文件夹为空'}</option>
              {state.voices.map(v => <option key={v.file} value={v.file}>{v.name}</option>)}
            </PillSelect>
            <div className="pet-btn-group">
              <button className="pet-btn-action play" disabled={!selectedVoice}
                onClick={() => void send({ type: 'playVoice', file: selectedVoice })}>播放语音</button>
              <button className="pet-btn-action stop" disabled={!state.isVoicePlaying}
                onClick={() => void send({ type: 'stopVoice' })}>停止语音</button>
            </div>
          </div>
          <p className="pet-setting-note">同角色的语音、表情和组合在不同服装间共用，动作随当前服装切换；播放语音时实验口型会跟随音频振幅。</p>
          <label className="pet-setting-row">表情
            <PillSelect aria-label="表情" value={state.expression} disabled={!state.expressions.length}
              onChange={e => void send({ type: 'expression', file: e.target.value })}>
              <option value="">{state.expressions.length ? '无表情（清除）' : '当前模型没有表情文件'}</option>
              {state.expressions.map(e => <option key={e.file} value={e.file}>{e.name}</option>)}
            </PillSelect>
          </label>
          <div className="pet-menu-heading">
            <button className="pet-pin-toggle" onClick={() => void send({ type: 'pin' })} disabled={state.pinBusy}>
              {state.alwaysOnTop ? '人物已置顶' : '人物置顶'}
            </button>
          </div>
        </div>}
        {settingsCategory === 'combination' && <div className="pet-controls-panel">
          <label className="pet-setting-row">组合类别
            <PillSelect aria-label="组合类别" value={state.combinationScope}
              onChange={e => void send({ type: 'combinationScope', scope: e.target.value as CombinationScope })}>
              <option value="character">角色语音</option>
              <option value="system">系统语音</option>
              <option value="custom">自定义</option>
              <option value="advanced">高级自定义</option>
            </PillSelect>
          </label>
          {state.officialCombinationCount === 0 && <>
            <label className="pet-setting-row">入场组合
              <PillSelect aria-label="入场组合" value={state.entryCombination}
                onChange={e => void send({ type: 'entryCombination', id: e.target.value })}>
                <option value="">不播放</option>
                {state.combinations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </PillSelect>
            </label>
            <p className="pet-setting-note">该角色没有官方组合，可指定一个自定义组合在角色加载完成后自动播放。</p>
          </>}
          <label className="pet-section-label" htmlFor="pet-combination">角色 / 系统语音组合</label>
          <PillSelect id="pet-combination" aria-label="角色 / 系统语音组合" value={selectedCombination}
            disabled={!scopedCombinations.length}
            onChange={e => { if (e.target.value) void send({ type: 'combination', id: e.target.value }); }}>
            <option value="">{scopedCombinations.length ? '选择后播放动作、表情和语音' : '当前类别没有语音组合'}</option>
            {scopedCombinations.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </PillSelect>
          <div className="pet-btn-group">
            <button className="pet-btn-action pet-btn-primary" disabled={!scopedCombinations.length}
              onClick={() => void send({ type: 'randomCombination' })}>随机播放</button>
            <button className="pet-btn-action pet-btn-primary" disabled={!selectedCombination}
              onClick={() => void send({ type: 'combination', id: selectedCombination })}>重播组合</button>
          </div>
          <section className="pet-voice-section" aria-label="新增自定义组合">
            <div className="pet-section-label">新增自定义组合</div>
            <PillSelect aria-label="自定义组合动作" value={customMotion}
              onChange={event => setCustomMotion(event.target.value)} disabled={!state.motions.length}>
              <option value="">选择动作</option>
              {state.motions.map(motion => <option key={motion.file} value={motion.file}>{motion.name}</option>)}
            </PillSelect>
            <PillSelect aria-label="自定义组合表情" value={customExpression}
              onChange={event => setCustomExpression(event.target.value)} disabled={!state.expressions.length}>
              <option value="">选择表情</option>
              {state.expressions.map(expression => <option key={expression.file} value={expression.file}>{expression.name}</option>)}
            </PillSelect>
            <div className="pet-btn-group pet-custom-voice-picker">
              <button className="pet-btn-action" type="button" onClick={() => void pickCustomVoice()}>选择语音文件</button>
              <span className="pet-setting-note">{customVoiceName || '尚未选择文件'}</span>
            </div>
            <input className="pet-input-search" aria-label="语音原文" placeholder="输入语音原文…"
              value={customVoiceText} onChange={event => setCustomVoiceText(event.target.value)} />
            <button className="pet-btn-action pet-btn-primary" type="button" disabled={customBusy || state.isModelLoading}
              onClick={() => void addCustomCombination()}>{customBusy ? '正在新增…' : '新增'}</button>
          </section>
          <button className="pet-btn-action pet-btn-primary" type="button" disabled={state.isModelLoading}
            onClick={() => void openAdvancedEditor()}>打开高级组合编辑器</button>
          <section className="pet-voice-section" aria-label="面部参数">
            <div className="pet-section-label">面部参数</div>
            {([
              ['ParamTear', '泪光（ParamTear）'],
              ['ParamCheek', '脸红（ParamCheek）'],
              ['ParamCheek2', '脸红 2（ParamCheek2）'],
            ] as const).map(([id, label]) => {
              const parameter = state.faceParameters.find(item => item.id === id);
              return <div className="pet-face-parameter-row" key={id}>
                <label className="pet-face-parameter-label" htmlFor={`face-param-${id}`}>
                  <span>{label}</span><span>{parameter ? parameter.value.toFixed(2) : '不可用'}</span>
                </label>
                <GameSlider id={`face-param-${id}`} aria-label={label} disabled={!parameter || state.isModelLoading}
                  min={parameter?.min ?? 0} max={parameter?.max ?? 1} step="0.01" value={parameter?.value ?? 0}
                  onChange={event => void send({ type: 'faceParameter', id, value: Number(event.target.value) })} />
                <button className="pet-btn-xs" type="button" disabled={!parameter || state.isModelLoading}
                  onClick={() => void send({ type: 'resetFaceParameter', id })}>重置</button>
              </div>;
            })}
            <p className="pet-setting-note">直接控制当前模型参数，效果取决于模型的参数绑定；切换模型后恢复该模型默认值。</p>
          </section>
          {state.combinationLoading && <p className="pet-setting-note">正在准备语音组合…</p>}
        </div>}
        {error && <p className="pet-setting-note" role="alert">{error}</p>}
        <div className="pet-status-bar" role="status">{error || state.statusMessage}</div>
        <div className="pet-controls-footer">{exitButton}</div>
      </>}
    </ControlsWindow>
  );
}
