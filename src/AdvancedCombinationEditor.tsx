import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { emitTo } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CONTROL_ACTION, CONTROL_STATE, usePetEvent, type ControlAction, type ControlState } from './petControls';
import type { AdvancedParameterKeyframe, AdvancedTimelineEvent, VoiceCombination } from './combinations';
import type { TouchRegion } from './touchRegions';
import './AdvancedCombinationEditor.css';

type Selection = { kind: 'event'; id: string } | { kind: 'keyframe'; id: string } | null;
const PARAM_IDS: AdvancedParameterKeyframe['parameterId'][] = ['ParamTear', 'ParamCheek', 'ParamCheek2'];

export function AdvancedCombinationEditor() {
  const [state, setState] = useState<ControlState | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [voicePath, setVoicePath] = useState('');
  const [voiceUrl, setVoiceUrl] = useState('');
  const [waveform, setWaveform] = useState<number[]>([]);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [duration, setDuration] = useState(30);
  const [cursor, setCursor] = useState(0);
  const [events, setEvents] = useState<AdvancedTimelineEvent[]>([]);
  const [keyframes, setKeyframes] = useState<AdvancedParameterKeyframe[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<'custom' | 'advanced-custom' | null>(null);
  const [editorList, setEditorList] = useState<VoiceCombination[]>([]);
  const [listBusy, setListBusy] = useState(false);
  const [page, setPage] = useState<'editor' | 'library' | 'touch' | 'mapping'>('editor');
  const [touchRegionId, setTouchRegionId] = useState('');
  const [touchMap, setTouchMap] = useState<Record<string, string[]>>({});
  const [touchSaving, setTouchSaving] = useState(false);
  const [meshMappings, setMeshMappings] = useState<TouchRegion[]>([]);
  const [selectedMeshId, setSelectedMeshId] = useState('');
  const [meshName, setMeshName] = useState('');
  const [meshSaving, setMeshSaving] = useState(false);
  const [meshOverlay, setMeshOverlay] = useState(false);
  const dragRef = useRef<{ id: string; type: 'event' | 'keyframe' } | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const safeDuration = Math.max(5, duration, ...events.map(item => item.atSeconds), ...keyframes.map(item => item.atSeconds));
  const gridStyle = { '--ace-tick-width': `${500 / safeDuration}%` } as CSSProperties;
  const ticks = useMemo(() => Array.from({ length: Math.floor(safeDuration / 5) + 1 }, (_, i) => i * 5), [safeDuration]);

  const send = async (action: ControlAction) => {
    try { await emitTo('main', CONTROL_ACTION, action); setError(''); }
    catch (reason) { setError(`与控制面板通信失败：${String(reason)}`); }
  };
  usePetEvent<ControlState>(CONTROL_STATE, setState, () => send({ type: 'sync', target: 'advanced-editor' }));
  useEffect(() => {
    if (state) return;
    const sync = () => { void emitTo('main', CONTROL_ACTION, { type: 'sync', target: 'advanced-editor' }).catch(() => {}); };
    const timer = window.setInterval(sync, 500);
    sync();
    return () => window.clearInterval(timer);
  }, [state]);
  useEffect(() => () => { if (voiceUrl) URL.revokeObjectURL(voiceUrl); }, [voiceUrl]);
  useEffect(() => {
    if (!state) return;
    setEditorList(state.combinations.filter(item => item.category === 'custom' || item.category === 'advanced-custom' || !!item.timeline));
    if (!touchRegionId || !state.touchRegions.some(region => region.id === touchRegionId)) setTouchRegionId(state.touchRegions[0]?.id || '');
  }, [state, touchRegionId]);
  useEffect(() => {
    if (!state) return;
    setMeshMappings(state.touchRegions);
    if (!selectedMeshId || !state.touchDrawableIds.includes(selectedMeshId)) setSelectedMeshId(state.touchDrawableIds[0] || '');
  }, [state?.character?.id, state?.modelDir, state?.touchRegions, state?.touchDrawableIds]);
  useEffect(() => {
    const mapping = meshMappings.find(region => (region.drawableIds || [region.id]).includes(selectedMeshId));
    setMeshName(mapping?.name || '');
  }, [selectedMeshId, meshMappings]);
  useEffect(() => {
    if (!state?.character?.id) return;
    void invoke<{ regions?: Record<string, string[]> }>('read_touch_combinations', { characterId: state.character.id })
      .then(config => setTouchMap(config.regions || {})).catch(() => setTouchMap({}));
  }, [state?.character?.id]);

  const clearEditor = () => {
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    setVoicePath(''); setVoiceUrl(''); setWaveform([]); setName(''); setText('');
    setDuration(30); setCursor(0); setEvents([]); setKeyframes([]); setSelection(null); setEditingId(null); setEditingCategory(null);
  };

  const openExisting = async (entry: VoiceCombination) => {
    setError(''); setEditingId(entry.id); setEditingCategory(entry.timeline ? 'advanced-custom' : 'custom'); setName(entry.name); setText(entry.text);
    setPage('editor');
    setEvents(entry.timeline?.events ? [...entry.timeline.events] : [
      ...(entry.motion ? [{ id: `event-${crypto.randomUUID()}`, atSeconds: 0, type: 'motion' as const, file: entry.motion }] : []),
      ...(entry.expression ? [{ id: `event-${crypto.randomUUID()}`, atSeconds: 0, type: 'expression' as const, file: entry.expression }] : []),
    ]);
    setKeyframes(entry.timeline?.parameterKeyframes ? [...entry.timeline.parameterKeyframes] : []);
    try {
      const sourcePath = await invoke<string>('custom_combination_file_path', { relativePath: entry.voice });
      const bytes = await invoke<ArrayBuffer>('read_audio_preview', { sourcePath });
      const extension = entry.voice.split('.').pop()?.toLowerCase();
      const mime = extension === 'mp3' ? 'audio/mpeg' : extension === 'ogg' ? 'audio/ogg'
        : extension === 'm4a' ? 'audio/mp4' : extension === 'aac' ? 'audio/aac'
          : extension === 'flac' ? 'audio/flac' : 'audio/wav';
      if (voiceUrl) URL.revokeObjectURL(voiceUrl);
      setVoicePath(sourcePath); setVoiceUrl(URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime })));
      setCursor(0); setWaveform([]);
    } catch (reason) { setError(`读取已有语音失败: ${String(reason)}`); }
  };

  const removeExisting = async (entry: VoiceCombination) => {
    if (!state || !window.confirm(`删除“${entry.name}”？`)) return;
    setListBusy(true);
    try {
      await invoke('delete_custom_combination', { characterId: state.character?.id, combinationId: entry.id });
      await send({ type: 'customCombinationDeleted', id: entry.id });
      setEditorList(items => items.filter(item => item.id !== entry.id));
      if (editingId === entry.id) clearEditor();
    } catch (reason) { setError(`删除失败: ${String(reason)}`); }
    finally { setListBusy(false); }
  };

  // A bundle is a single JSON file carrying the voice plus every motion and
  // expression the combination uses; it stays bound to the current character.
  const exportBundle = async (entry: VoiceCombination) => {
    if (!state?.character?.id) return;
    setListBusy(true); setNotice(''); setError('');
    try {
      const path = await invoke<string | null>('export_combination_bundle', {
        characterId: state.character.id, modelDir: state.modelDir, combinationId: entry.id,
      });
      if (path) setNotice(`已导出：${path.split(/[\\/]/).pop()}`);
    } catch (reason) { setError(`导出失败：${String(reason)}`); }
    finally { setListBusy(false); }
  };
  const importBundle = async () => {
    if (!state?.character?.id) return;
    setListBusy(true); setNotice(''); setError('');
    try {
      const combination = await invoke<VoiceCombination | null>('import_combination_bundle', {
        characterId: state.character.id, modelDir: state.modelDir,
      });
      if (!combination) return;
      await send({ type: 'customCombinationAdded', combination });
      setEditorList(items => items.some(item => item.id === combination.id) ? items : [...items, combination]);
      setNotice(`已导入：${combination.name}`);
    } catch (reason) { setError(`导入失败：${String(reason)}`); }
    finally { setListBusy(false); }
  };

  const saveTouchMap = async () => {    if (!state?.character?.id) return;
    setTouchSaving(true);
    try {
      await invoke('write_touch_combinations', { characterId: state.character.id,
        config: { version: 1, characterId: state.character.id, regions: touchMap } });
      setError('');
    } catch (reason) { setError(`保存触摸映射失败: ${String(reason)}`); }
    finally { setTouchSaving(false); }
  };

  const applyMeshMapping = () => {
    if (!selectedMeshId || !meshName.trim()) { setError('请选择 ArtMesh 并输入部位名称。'); return; }
    const label = meshName.trim();
    setMeshMappings(current => {
      const withoutMesh = current.flatMap(region => {
        const ids = (region.drawableIds || [region.id]).filter(id => id !== selectedMeshId);
        return ids.length ? [{ ...region, drawableIds: ids }] : [];
      });
      const index = withoutMesh.findIndex(region => region.name === label);
      if (index >= 0) {
        const ids = withoutMesh[index].drawableIds || [withoutMesh[index].id];
        withoutMesh[index] = { ...withoutMesh[index], drawableIds: [...ids, selectedMeshId] };
        return withoutMesh;
      }
      const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'region';
      return [...withoutMesh, { id: `touch-${slug}-${crypto.randomUUID().slice(0, 8)}`, name: label, drawableIds: [selectedMeshId] }];
    });
    setError('');
  };
  const removeMeshMapping = () => {
    if (!selectedMeshId) return;
    setMeshMappings(current => current.flatMap(region => {
      const ids = (region.drawableIds || [region.id]).filter(id => id !== selectedMeshId);
      return ids.length ? [{ ...region, drawableIds: ids }] : [];
    }));
  };
  const saveMeshMappings = async () => {
    if (!state?.character?.id || !state.modelDir) return;
    setMeshSaving(true);
    try {
      await invoke('write_touch_map', { characterId: state.character.id, modelDir: state.modelDir, regions: meshMappings });
      await send({ type: 'touchRegionsUpdated', regions: meshMappings });
      setError('');
    } catch (reason) { setError(`保存 ArtMesh 映射失败: ${String(reason)}`); }
    finally { setMeshSaving(false); }
  };
  const selectMesh = (id: string) => {
    setSelectedMeshId(id);
    if (meshOverlay) void send({ type: 'touchMeshSelection', id });
  };
  const toggleMeshOverlay = (enabled: boolean) => {
    setMeshOverlay(enabled);
    void send({ type: 'touchMeshOverlay', enabled });
    if (enabled && selectedMeshId) void send({ type: 'touchMeshSelection', id: selectedMeshId });
  };

  const chooseVoice = async () => {
    try {
      const selected = await invoke<string | null>('pick_audio_file');
      if (!selected) return;
      const bytes = await invoke<ArrayBuffer>('read_audio_preview', { sourcePath: selected });
      const extension = selected.split('.').pop()?.toLowerCase();
      const mime = extension === 'mp3' ? 'audio/mpeg' : extension === 'ogg' ? 'audio/ogg'
        : extension === 'm4a' ? 'audio/mp4' : extension === 'aac' ? 'audio/aac'
          : extension === 'flac' ? 'audio/flac' : 'audio/wav';
      const data = new Uint8Array(bytes);
      const url = URL.createObjectURL(new Blob([data], { type: mime }));
      setVoicePath(selected); setVoiceUrl(url); setWaveform([]); setCursor(0);
      try {
        const AudioContextType = window.AudioContext;
        const context = new AudioContextType();
        const decoded = await context.decodeAudioData(data.slice().buffer);
        const samples = decoded.getChannelData(0);
        const bucketCount = 220;
        const stride = Math.max(1, Math.floor(samples.length / bucketCount));
        const peaks = Array.from({ length: bucketCount }, (_, bucket) => {
          let peak = 0;
          for (let index = bucket * stride; index < Math.min(samples.length, (bucket + 1) * stride); index++) peak = Math.max(peak, Math.abs(samples[index]));
          return peak;
        });
        setWaveform(peaks);
        await context.close();
      } catch { setWaveform([]); }
    }
    catch (reason) { setError(`选择音频失败：${String(reason)}`); }
  };
  const seek = (seconds: number) => {
    const next = Math.max(0, Math.min(safeDuration, seconds));
    setCursor(next);
    if (audioRef.current && Number.isFinite(audioRef.current.duration)) audioRef.current.currentTime = next;
  };
  const timeAt = (clientX: number, lane: HTMLElement) => {
    const bounds = lane.getBoundingClientRect();
    return Math.max(0, Math.min(safeDuration, ((clientX - bounds.left) / bounds.width) * safeDuration));
  };
  const addEvent = (type: 'motion' | 'expression') => {
    if (!state) return;
    const list = type === 'motion' ? state.motions : state.expressions;
    if (!list.length) return;
    const item: AdvancedTimelineEvent = {
      id: `event-${crypto.randomUUID()}`, atSeconds: cursor, type, file: list[0].file,
    };
    setEvents(current => [...current, item]);
    setSelection({ kind: 'event', id: item.id });
  };
  const addKeyframe = (parameterId: AdvancedParameterKeyframe['parameterId']) => {
    const parameter = state?.faceParameters.find(item => item.id === parameterId);
    if (!parameter) return;
    const point: AdvancedParameterKeyframe = {
      id: `key-${crypto.randomUUID()}`, atSeconds: cursor, parameterId, value: parameter.value,
    };
    setKeyframes(current => [...current, point]);
    setSelection({ kind: 'keyframe', id: point.id });
  };
  const selectedEvent = selection?.kind === 'event' ? events.find(item => item.id === selection.id) : undefined;
  const selectedKeyframe = selection?.kind === 'keyframe' ? keyframes.find(item => item.id === selection.id) : undefined;
  const updateTime = (id: string, type: 'event' | 'keyframe', atSeconds: number) => {
    const at = Math.max(0, Number.isFinite(atSeconds) ? atSeconds : 0);
    seek(at);
    if (type === 'event') setEvents(items => items.map(item => item.id === id ? { ...item, atSeconds: at } : item));
    else setKeyframes(items => items.map(item => item.id === id ? { ...item, atSeconds: at } : item));
  };
  const save = async () => {
    if (!state?.character?.id || !voicePath || !text.trim()) {
      setError('请选择语音文件并填写原文。');
      return;
    }
    setSaving(true);
    try {
      const combination = await invoke<VoiceCombination>('add_custom_combination', {
        input: {
          characterId: state.character.id,
          modelDir: state.modelDir,
          sourcePath: voicePath,
          name: name.trim() || undefined,
          text: text.trim(),
          motion: events.find(item => item.type === 'motion')?.file || '',
          expression: events.find(item => item.type === 'expression')?.file || '',
          timeline: editingCategory === 'custom' ? undefined : { version: 1, events, parameterKeyframes: keyframes },
          existingId: editingId || undefined,
        },
      });
      await send({ type: 'customCombinationAdded', combination });
      setEditorList(items => items.some(item => item.id === combination.id)
        ? items.map(item => item.id === combination.id ? combination : item) : [...items, combination]);
      clearEditor();
    } catch (reason) { setError(`保存失败：${String(reason)}`); }
    finally { setSaving(false); }
  };
  const beginDrag = (id: string, type: 'event' | 'keyframe', event: ReactPointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id, type };
    setSelection({ kind: type, id });
  };
  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    const lane = event.currentTarget.parentElement;
    if (lane) updateTime(dragRef.current.id, dragRef.current.type, timeAt(event.clientX, lane));
  };
  const finishDrag = () => { dragRef.current = null; };
  const markerPosition = (seconds: number) => `${Math.max(0, Math.min(100, seconds / safeDuration * 100))}%`;

  return <main className="ace-app">
    <header className="ace-topbar">
      <div className="ace-brand"><span className="ace-brand-mark">HP</span><div><strong>高级组合编辑器</strong><small>{state?.character?.name || '等待模型'} · {state?.modelJson || ''}</small></div></div>
      <div className="ace-top-actions"><button onClick={() => void save()} disabled={saving || !state || state.isModelLoading}>{saving ? '保存中…' : editingId ? `覆盖${editingCategory === 'custom' ? '普通自定义' : '高级自定义'}` : '保存为高级自定义'}</button>
        <button className="ace-close" onClick={() => void getCurrentWindow().hide()} aria-label="关闭编辑器">×</button></div>
    </header>
    <nav className="ace-pages" aria-label="编辑器页面">
      <button className={page === 'editor' ? 'active' : ''} onClick={() => setPage('editor')}>时间轴编辑</button>
      <button className={page === 'library' ? 'active' : ''} onClick={() => setPage('library')}>组合库</button>
      <button className={page === 'touch' ? 'active' : ''} onClick={() => setPage('touch')}>触摸映射</button>
      <button className={page === 'mapping' ? 'active' : ''} onClick={() => setPage('mapping')}>ArtMesh 映射</button>
    </nav>
    {page === 'library' && <section className="ace-library">
      <div className="ace-library-head"><strong>自定义组合</strong><button className="ace-secondary" onClick={() => { clearEditor(); setPage('editor'); }}>新建</button>
        <button className="ace-secondary" disabled={listBusy || !state} onClick={() => void importBundle()}>导入组合</button>
        <span className="ace-library-hint">导入导出按角色区分，只能在同一角色的组合之间移动</span></div>
      {notice && <p className="ace-notice">{notice}</p>}
      {error && <p className="ace-error ace-error-block">{error}</p>}
      {!editorList.length && <span className="ace-library-empty">还没有自定义组合。</span>}
      {(['custom', 'advanced-custom'] as const).map(category => {
        const items = editorList.filter(item => category === 'advanced-custom' ? item.category === category || !!item.timeline : item.category === category && !item.timeline);
        if (!items.length) return null;
        return <div className="ace-library-group" key={category}><span>{category === 'custom' ? '普通自定义' : '高级自定义'}</span>
          {items.map(item => <div className={`ace-library-item${editingId === item.id ? ' active' : ''}`} key={item.id}>
            <button className="ace-library-open" onClick={() => void openExisting(item)}>{item.name}</button>
            <small>{item.text}</small>
            <button className="ace-library-export" disabled={listBusy} onClick={() => void exportBundle(item)}>导出</button>
            <button className="ace-library-delete" disabled={listBusy} onClick={() => void removeExisting(item)}>删除</button>
          </div>)}
        </div>;
      })}
    </section>}
    {page === 'touch' && <section className="ace-touch-page">
      <div className="ace-touch-head"><strong>触摸映射</strong><span>未配置时默认从“一言1”到“一言10”随机播放。</span><button className="ace-save" disabled={touchSaving || !touchRegionId} onClick={() => void saveTouchMap()}>{touchSaving ? '保存中…' : '保存映射'}</button></div>
      <div className="ace-touch-layout">
        <div className="ace-touch-regions">{state?.touchRegions.map(region => <button key={region.id} className={touchRegionId === region.id ? 'active' : ''} onClick={() => setTouchRegionId(region.id)}><b>{region.name || region.id}</b><small>{region.id}{region.drawableIds?.length ? ` · ${region.drawableIds.join(', ')}` : ''}</small></button>)}</div>
        <div className="ace-touch-combinations">{(() => { const selected = new Set(touchMap[touchRegionId] || []); return <>
          <div className="ace-touch-current"><strong>{state?.touchRegions.find(region => region.id === touchRegionId)?.name || touchRegionId || '选择部位'}</strong><button onClick={() => setTouchMap(map => ({ ...map, [touchRegionId]: [] }))}>改用默认「一言1–10」</button></div>
          {state?.combinations.filter(item => item.category !== 'system').map(item => <label key={item.id}><input type="checkbox" checked={selected.has(item.id)} onChange={event => setTouchMap(map => ({ ...map, [touchRegionId]: event.target.checked ? [...(map[touchRegionId] || []), item.id] : (map[touchRegionId] || []).filter(id => id !== item.id) }))} /><span>{item.name}</span><small>{item.category === 'advanced-custom' || item.timeline ? '高级自定义' : item.category === 'custom' ? '普通自定义' : '角色'}</small></label>)}
        </>; })()}</div>
      </div>
    </section>}
    {page === 'mapping' && <section className="ace-touch-page">
      <div className="ace-touch-head"><strong>ArtMesh 映射</strong><span>只有已映射的 ArtMesh 可以点击或拖动；部位名称由你自定义。</span><button className="ace-save" disabled={meshSaving || !state?.modelDir} onClick={() => void saveMeshMappings()}>{meshSaving ? '保存中…' : '保存 ArtMesh 映射'}</button></div>
      <div className="ace-mapping-layout">
        <div className="ace-touch-regions ace-mesh-list">
          <div className="ace-mapping-section-title">当前模型 ArtMesh</div>
          {!state?.touchDrawableIds.length && <span className="ace-library-empty">模型尚未加载或没有可用网格。</span>}
          {state?.touchDrawableIds.map(id => {
            const mapped = meshMappings.find(region => (region.drawableIds || [region.id]).includes(id));
            return <button key={id} className={selectedMeshId === id ? 'active' : ''} onClick={() => selectMesh(id)}><b>{id}</b><small>{mapped?.name || '未映射'}</small></button>;
          })}
        </div>
        <div className="ace-touch-combinations ace-mapping-editor">
          <div className="ace-touch-current"><strong>{selectedMeshId || '选择 ArtMesh'}</strong><label className="ace-mesh-toggle"><input type="checkbox" checked={meshOverlay && !!selectedMeshId} disabled={!selectedMeshId} onChange={event => toggleMeshOverlay(event.target.checked)} /> 显示当前网格</label></div>
          <label className="ace-mapping-name">部位名称<input value={meshName} onChange={event => setMeshName(event.target.value)} placeholder="例如：脸、左手" disabled={!selectedMeshId} /></label>
          <div className="ace-mapping-actions"><button className="ace-save" disabled={!selectedMeshId} onClick={applyMeshMapping}>添加/更新映射</button><button className="ace-secondary" disabled={!selectedMeshId} onClick={removeMeshMapping}>移除当前映射</button></div>
          <div className="ace-mapping-summary"><strong>已映射部位</strong>{meshMappings.length ? meshMappings.map(region => <div key={region.id}><span>{region.name}</span><small>{(region.drawableIds || [region.id]).join(', ')}</small></div>) : <span className="ace-library-empty">暂无映射</span>}</div>
          <div className="ace-error" role="alert">{error}</div>
        </div>
      </div>
    </section>}
    {page === 'editor' && <>
    <section className="ace-project-bar">
      <label>名称<input value={name} onChange={event => setName(event.target.value)} placeholder="组合名称" /></label>
      <button className="ace-audio-pick" onClick={() => void chooseVoice()}>{voicePath ? voicePath.split(/[\\/]/).pop() : '导入语音'}</button>
      <label>长度<input type="number" min="5" step="5" value={duration} onChange={event => setDuration(Math.max(5, Number(event.target.value) || 5))} /><span>秒</span></label>
      <label className="ace-transcript">原文<input value={text} onChange={event => setText(event.target.value)} placeholder="台词原文" /></label>
    </section>
    <section className="ace-toolbar">
      <div className="ace-toolbar-group"><span>添加轨道片段</span>
        <button disabled={!state?.motions.length} onClick={() => addEvent('motion')}>＋ 动作</button>
        <button disabled={!state?.expressions.length} onClick={() => addEvent('expression')}>＋ 表情</button>
      </div>
      <div className="ace-toolbar-group"><span>参数关键帧</span>
        {PARAM_IDS.map(id => <button key={id} disabled={!state?.faceParameters.some(item => item.id === id)} onClick={() => addKeyframe(id)}>＋ {id}</button>)}
      </div>
      <label className="ace-cursor">播放头<input type="number" min="0" step="0.01" value={cursor.toFixed(2)}
        onChange={event => setCursor(Math.max(0, Number(event.target.value) || 0))} /> 秒</label>
    </section>
    <section className="ace-transport">
      <audio ref={audioRef} src={voiceUrl || undefined} controls preload="metadata" onTimeUpdate={event => setCursor(event.currentTarget.currentTime)}
        onLoadedMetadata={event => setDuration(Math.max(5, Math.ceil(event.currentTarget.duration / 5) * 5))} />
      <span>{cursor.toFixed(2)} 秒</span>
    </section>
    <section className="ace-timeline-shell">
      <div className="ace-timeline-head"><div className="ace-track-head-label">轨道</div><div className="ace-ruler" style={gridStyle}>
        {ticks.map(tick => <span key={tick} style={{ left: markerPosition(tick) }}>{tick.toFixed(2)}</span>)}
        <div className="ace-playhead" style={{ left: markerPosition(cursor) }} />
      </div></div>
      <div className="ace-track-row ace-audio-row"><div className="ace-track-name"><b className="audio-dot" />语音</div>
        <div className="ace-track-lane ace-audio-lane" style={gridStyle} onPointerDown={event => seek(timeAt(event.clientX, event.currentTarget))}>
          {waveform.map((peak, index) => <i key={index} style={{ left: `${(index / waveform.length) * 100}%`, height: `${Math.max(2, peak * 48)}px` }} />)}
          <div className="ace-playhead" style={{ left: markerPosition(cursor) }} />
        </div>
      </div>
      <div className="ace-track-row"><div className="ace-track-name"><b className="motion-dot" />动作</div>
        <div className="ace-track-lane" style={gridStyle} onPointerDown={event => seek(timeAt(event.clientX, event.currentTarget))}>
          {events.filter(item => item.type === 'motion').map(item => <button key={item.id} className={`ace-clip motion-clip ${selection?.id === item.id ? 'selected' : ''}`}
            style={{ left: markerPosition(item.atSeconds) }} onPointerDown={event => beginDrag(item.id, 'event', event)} onPointerMove={moveDrag} onPointerUp={finishDrag}
            onClick={event => { event.stopPropagation(); setSelection({ kind: 'event', id: item.id }); }} title={item.file}>{state?.motions.find(m => m.file === item.file)?.name || item.file.split('/').pop()}</button>)}
          <div className="ace-playhead" style={{ left: markerPosition(cursor) }} />
        </div>
      </div>
      <div className="ace-track-row"><div className="ace-track-name"><b className="expression-dot" />表情</div>
        <div className="ace-track-lane" style={gridStyle} onPointerDown={event => seek(timeAt(event.clientX, event.currentTarget))}>
          {events.filter(item => item.type === 'expression').map(item => <button key={item.id} className={`ace-clip expression-clip ${selection?.id === item.id ? 'selected' : ''}`}
            style={{ left: markerPosition(item.atSeconds) }} onPointerDown={event => beginDrag(item.id, 'event', event)} onPointerMove={moveDrag} onPointerUp={finishDrag}
            onClick={event => { event.stopPropagation(); setSelection({ kind: 'event', id: item.id }); }} title={item.file}>{state?.expressions.find(m => m.file === item.file)?.name || item.file.split('/').pop()}</button>)}
          <div className="ace-playhead" style={{ left: markerPosition(cursor) }} />
        </div>
      </div>
      {PARAM_IDS.map(id => <div className="ace-track-row ace-param-row" key={id}><div className="ace-track-name"><b className="parameter-dot" />{id}</div>
        <div className="ace-track-lane" style={gridStyle} onPointerDown={event => seek(timeAt(event.clientX, event.currentTarget))}>
          {keyframes.filter(point => point.parameterId === id).map(point => <button key={point.id} className={`ace-key ${selection?.id === point.id ? 'selected' : ''}`}
            style={{ left: markerPosition(point.atSeconds), top: `${Math.max(12, 50 - point.value * 24)}px` }} onPointerDown={event => beginDrag(point.id, 'keyframe', event)}
            onPointerMove={moveDrag} onPointerUp={finishDrag} onClick={event => { event.stopPropagation(); setSelection({ kind: 'keyframe', id: point.id }); }} title={`${point.atSeconds.toFixed(2)} 秒 · ${point.value.toFixed(2)}`} />)}
          <div className="ace-playhead" style={{ left: markerPosition(cursor) }} />
        </div>
      </div>)}
    </section>
    <section className="ace-inspector">
      <div className="ace-inspector-title">{selectedEvent ? '片段' : selectedKeyframe ? '关键帧' : '选择项'}</div>
      {selectedEvent && <>
        <label>时间<input type="number" min="0" step="0.01" value={selectedEvent.atSeconds} onChange={event => updateTime(selectedEvent.id, 'event', Number(event.target.value))} /> 秒</label>
        <label className="ace-wide">素材<select value={selectedEvent.file} onChange={event => setEvents(items => items.map(item => item.id === selectedEvent.id ? { ...item, file: event.target.value } : item))}>
          {(selectedEvent.type === 'motion' ? state?.motions : state?.expressions)?.map(item => <option key={item.file} value={item.file}>{item.name}</option>)}
        </select></label>
        <button className="ace-delete" onClick={() => { setEvents(items => items.filter(item => item.id !== selectedEvent.id)); setSelection(null); }}>删除片段</button>
      </>}
      {selectedKeyframe && (() => {
        const parameter = state?.faceParameters.find(item => item.id === selectedKeyframe.parameterId);
        return <>
          <label>时间<input type="number" min="0" step="0.01" value={selectedKeyframe.atSeconds} onChange={event => updateTime(selectedKeyframe.id, 'keyframe', Number(event.target.value))} /> 秒</label>
          <label>参数<select value={selectedKeyframe.parameterId} onChange={event => setKeyframes(items => items.map(item => item.id === selectedKeyframe.id
            ? { ...item, parameterId: event.target.value as AdvancedParameterKeyframe['parameterId'] } : item))}>{PARAM_IDS.map(id => <option key={id}>{id}</option>)}</select></label>
          <label>数值<input type="number" min={parameter?.min ?? 0} max={parameter?.max ?? 1} step="0.01" value={selectedKeyframe.value}
            onChange={event => setKeyframes(items => items.map(item => item.id === selectedKeyframe.id ? { ...item, value: Number(event.target.value) } : item))} /></label>
          <input className="ace-value-slider" aria-label="参数值" type="range" min={parameter?.min ?? 0} max={parameter?.max ?? 1} step="0.01" value={selectedKeyframe.value}
            onChange={event => setKeyframes(items => items.map(item => item.id === selectedKeyframe.id ? { ...item, value: Number(event.target.value) } : item))} />
          <button className="ace-delete" onClick={() => { setKeyframes(items => items.filter(item => item.id !== selectedKeyframe.id)); setSelection(null); }}>删除关键帧</button>
        </>;
      })()}
      {!selectedEvent && !selectedKeyframe && <span className="ace-empty-selection">选择一个片段或关键帧</span>}
      <div className="ace-error" role="alert">{error}</div>
    </section>
    <footer className="ace-footer"><span>{events.length} 个片段 · {keyframes.length} 个参数关键帧</span>
      <div><button className="ace-secondary" onClick={() => { setEvents([]); setKeyframes([]); setSelection(null); }}>清空时间轴</button>
        <button className="ace-save" onClick={() => void save()} disabled={saving || !state || state.isModelLoading}>{saving ? '保存中…' : editingId ? `覆盖${editingCategory === 'custom' ? '普通自定义' : '高级自定义'}` : '保存为高级自定义'}</button></div>
    </footer></>}
  </main>;
}
