import React, { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emitTo } from '@tauri-apps/api/event';
import { CONTROL_ACTION, CONTROL_STATE, DEFAULT_SCALE, usePetEvent, type ControlAction, type ControlState, type MotionItem, type ModelChoice, type CharacterProfile, type CharacterVoiceGroup, type FaceParameterControl } from './petControls';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ViewerCanvas } from './viewer/ViewerCanvas';
import { ViewerRenderer } from './viewer/cubism/renderer';
import { Live2DModelWrapper } from './viewer/cubism/model';
import { loadModelPackageFromDisk } from './viewer/cubism/resources';
import {
  isCubismCoreAvailable,
  acquireCubismFramework,
  releaseCubismFramework,
} from './viewer/cubism/runtime';
import { PET_REFERENCE_SIZE, petWindowSize, type PetBounds } from './petViewport';
import { readGraphics, normalizeGraphics, GRAPHICS_KEY, type GraphicsSettings, type GraphicsInfo } from './viewer/graphics';
import './PetApp.css';
import { getTheme, switchTheme } from './theme';
import { hasDirectPointer } from './pointerInput';
import { startWindowDrag } from './windowDrag';
import { commonUiAssets } from './commonUiAssets';
import type { TouchRegion } from './touchRegions';
import { CUSTOM_BGM_GAIN, useBgm } from './useBgm';
import { availableCombinations, randomCombination, combinationsInScope, resolveMotionFile, type CombinationScope, type CombinationManifest, type VoiceCombination } from './combinations';

// Imported combination assets live under custom/<id>/assets and are addressed by
// workspace-relative paths, so they are read through read_runtime_file instead of
// the model package reader.
const isCustomAsset = (file: string) => file.replace(/\\/g, '/').startsWith('custom/');

// The splash window is created by Tauri at launch; the pet closes it after the
// first model frame so users see progress from the very first moment.
let splashDismissed = false;
function dismissSplash() {
  if (splashDismissed) return;
  splashDismissed = true;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    void invoke('close_splash').catch(() => { /* already gone */ });
  }));
}
import { AdvancedCombinationManager } from './advancedCombinationManager';

interface ModelScanResult {
  model_json_name: string;
  shared_resources_dir: string;
  bgm_resources_dir: string;
  available_models: ModelChoice[];
  character: CharacterProfile;
  touch_regions: TouchRegion[];
  motions: MotionItem[];
  voices: VoiceItem[];
  music?: VoiceItem[];
  custom_bgm?: VoiceItem;
  custom_bgm_dir?: string;
  official_combination_count?: number;
  entry_combination?: string;
  expressions: MotionItem[];
  combination_manifest?: CombinationManifest | null;
  character_voices: CharacterVoiceGroup[];
}

interface VoiceItem { file: string; name: string }

const PET_SCALE_KEY = 'pet.scale.v1';
const VOICE_VOLUME_KEY = 'pet.voiceVolume.v1';
function readVoiceVolume(): number {
  try {
    const raw = localStorage.getItem(VOICE_VOLUME_KEY);
    if (raw === null) return 0.5;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
  } catch { return 0.5; }
}
function readPetScale(): number {
  try {
    const value = Number.parseFloat(localStorage.getItem(PET_SCALE_KEY) ?? '');
    // New baseline: 4 = 100% (previously the 400% maximum); allowed 50%..200%.
    if (Number.isFinite(value)) return Math.min(8, Math.max(2, value));
  } catch { /* Storage unavailable: use the normal first-launch size. */ }
  return DEFAULT_SCALE;
}

export const PetApp: React.FC = () => {
  const bgm = useBgm();
  const [modelDir, setModelDir] = useState<string>('');
  const [modelJson, setModelJson] = useState<string>('');
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [availableModels, setAvailableModels] = useState<ModelChoice[]>([]);
  const [character, setCharacter] = useState<CharacterProfile | null>(null);
  const loadedCharacterRef = useRef('');
  const [hasTouchMap, setHasTouchMap] = useState(false);
  const [touchRegions, setTouchRegions] = useState<TouchRegion[]>([]);
  const [touchDrawableIds, setTouchDrawableIds] = useState<string[]>([]);
  const touchCombinationConfigRef = useRef<Record<string, string[]>>({});
  const [motions, setMotions] = useState<MotionItem[]>([]);
  const [voices, setVoices] = useState<VoiceItem[]>([]);
  const [characterVoices, setCharacterVoices] = useState<CharacterVoiceGroup[]>([]);
  const [faceParameters, setFaceParameters] = useState<FaceParameterControl[]>([]);
  const [selectedMotion, setSelectedMotion] = useState('');
  const [selectedVoice, setSelectedVoice] = useState('');
  const [expressions, setExpressions] = useState<MotionItem[]>([]);
  const [expression, setExpression] = useState('');
  const expressionRequest = useRef(0);
  const [combinations, setCombinations] = useState<VoiceCombination[]>([]);
  const combinationsRef = useRef<VoiceCombination[]>([]);
  const [combination, setCombination] = useState('');
  const [combinationScope, setCombinationScope] = useState<CombinationScope>('character');
  const combinationScopeRef = useRef<CombinationScope>('character');
  const lastCombinationRef = useRef('');
  const greetedModelDirRef = useRef('');
  const startupGreetingRef = useRef<(id: string) => void>(() => {});
  const [combinationLoading, setCombinationLoading] = useState(false);
  const combinationRequest = useRef(0);
  const [dialogue, setDialogue] = useState<ControlState['dialogue']>(null);
  const [voicePageText, setVoicePageText] = useState<ControlState['voicePageText']>(null);
  const dialogueRevision = useRef(0);
  const characterNameRef = useRef('角色');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isVoicePlaying, setIsVoicePlaying] = useState<boolean>(false);
  const [voiceVolume, setVoiceVolume] = useState<number>(readVoiceVolume);
  useEffect(() => {
    if (voiceAudioRef.current) voiceAudioRef.current.volume = voiceVolume * bgm.masterVolume;
  }, [voiceVolume, bgm.masterVolume]);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [scale, setScale] = useState<number>(readPetScale);
  const [bgmBuiltin, setBgmBuiltin] = useState(false);
  const [officialCombinationCount, setOfficialCombinationCount] = useState(0);
  const [entryCombination, setEntryCombination] = useState('');
  const frameBaselineRef = useRef(0);

  // The startup splash must stay until the pet has actually painted a frame with
  // the new model; dismissing it when loading finishes can happen before the
  // canvas has anything on screen.
  const waitForPaintedModel = (attempt: number): void => {
    const renderer = rendererRef.current;
    if (!renderer || !modelRef.current
      || renderer.totalFrames >= frameBaselineRef.current + 2 || attempt > 240) {
      dismissSplash();
      return;
    }
    requestAnimationFrame(() => waitForPaintedModel(attempt + 1));
  };
  const [bgmCustom, setBgmCustom] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(true);
  const [pinBusy, setPinBusy] = useState(false);
  const [rememberWindowPosition, setRememberWindowPosition] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string>('正在初始化...');
  const [renderer, setRenderer] = useState<ViewerRenderer | null>(null);
  const [clickedPart, setClickedPart] = useState('尚未点击');
  const [showTouchMeshes, setShowTouchMeshes] = useState(false);
  const [touchMeshSelection, setTouchMeshSelection] = useState('');
  const touchPressRef = useRef<{ pointerId: number; x: number; y: number; part: string; dragged: boolean } | null>(null);

  const [graphics, setGraphics] = useState(readGraphics);
  const [graphicsInfo, setGraphicsInfo] = useState<GraphicsInfo | null>(null);
  const graphicsRef = useRef(graphics);
  const [idleMotion, setIdleMotion] = useState('');
  const idleRef = useRef('');
  const modelDirRef = useRef('');
  const sharedResourcesDirRef = useRef('');
  const motionRequest = useRef(0);
  const idleStarterRef = useRef<() => void>(() => {});
  const idleStorageKey = (dir: string) => `pet.idle.v1:${dir.split('\\').join('/').toLowerCase()}`;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ViewerRenderer | null>(null);
  const modelRef = useRef<Live2DModelWrapper | null>(null);
  const scaleRef = useRef(scale);
  const [petBounds, setPetBounds] = useState<PetBounds | null>(null);
  const resizeQueue = useRef(Promise.resolve());
  const loadGeneration = useRef(0);
  const voiceGeneration = useRef(0);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceUrlRef = useRef<string | null>(null);
  const voiceQueueRef = useRef<string[]>([]);
  const voiceContextRef = useRef<AudioContext | null>(null);
  const voiceSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const voiceAnalyserRef = useRef<AnalyserNode | null>(null);
  const voiceFrameRef = useRef<number | null>(null);
  const voiceFinishTimerRef = useRef<number | null>(null);
  const advancedCombinationManager = useRef(new AdvancedCombinationManager());
  const faceParameterUiUpdateAt = useRef(0);
  const faceParameterUiPending = useRef(new Map<string, number>());

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    let lastInteractive: boolean | undefined;
    const tick = async () => {
      try {
        const cursor = await invoke<{ x: number; y: number; visible: boolean; pressed: boolean }>('controls_cursor');
        if (stopped) return;
        if (cursor.visible && !cursor.pressed && !hasDirectPointer()) {
          const canvas = canvasRef.current;
          const renderer = rendererRef.current;
          const rect = canvas?.getBoundingClientRect();
          const region = canvas && renderer && rect
            ? renderer.hitTestTouchRegion(rect.left + cursor.x, rect.top + cursor.y)
            : null;
          const interactive = region !== null;
          if (interactive !== lastInteractive) {
            await invoke('controls_input', { interactive });
            lastInteractive = interactive;
          }
        }
      } catch (error) {
        console.warn('Character window hit test', error);
      } finally {
        if (!stopped) timer = window.setTimeout(tick, 16);
      }
    };
    void tick();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Coalesce slider input; native resize requests must run sequentially.
    const timer = window.setTimeout(() => {
      resizeQueue.current = resizeQueue.current.then(async () => {
        if (cancelled) return;
        await invoke('resize_pet_window', petWindowSize(scale, petBounds));
        if (!cancelled) rendererRef.current?.setTransform({ zoom: scale, panX: 0, panY: 0 });
      }).catch(err => {
        if (!cancelled) setStatusMessage(`调整人物窗口失败: ${String(err)}`);
      });
    }, 75);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [scale, petBounds]);

  useEffect(() => {
    void invoke<boolean>('get_remember_window_position').then(setRememberWindowPosition)
      .catch(err => setStatusMessage(`读取位置记忆设置失败: ${String(err)}`));
    getCurrentWindow()
      .isAlwaysOnTop()
      .then(setAlwaysOnTop)
      .catch((err) => console.warn('读取窗口置顶状态失败:', err));
  }, []);

  // 1. 扫描并加载模型目录
  const loadModelFromDirectory = useCallback(
    async (dir: string) => {
      const generation = ++loadGeneration.current;
      setIsModelLoading(true);
      setModelDir(dir);
      motionRequest.current++;
      expressionRequest.current++;
      combinationRequest.current++;
      stopVoice();
      setCombinations([]);
      combinationsRef.current = [];
      setCombination('');
      lastCombinationRef.current = '';
      setCombinationLoading(false);
      setDialogue(null);
      setVoicePageText(null);
      setExpressions([]);
      setMotions([]);
      setVoices([]);
      setCharacterVoices([]);
      setFaceParameters([]);
      setIsPlaying(false);
      setClickedPart('尚未点击');
      setExpression('');
      setSelectedMotion('');
      setSelectedVoice('');
      modelDirRef.current = dir;
      idleRef.current = '';
      setIdleMotion('');
      setStatusMessage(`正在扫描目录: ${dir}...`);
      const scanStarted = performance.now();
      try {
        const scan: ModelScanResult = await invoke('scan_model_dir', { dir });
        if (import.meta.env.DEV) {
          console.info(`[startup] scan_model_dir ${Math.round(performance.now() - scanStarted)}ms`);
        }
        if (generation !== loadGeneration.current) return;
        sharedResourcesDirRef.current = scan.shared_resources_dir || dir;
        setModelJson(scan.model_json_name);
        setAvailableModels(scan.available_models || []);
        setMotions(scan.motions);
        setVoices(scan.voices || []);
        setCharacterVoices(scan.character_voices || []);
        setSelectedMotion(scan.motions[0]?.file || '');
        setSelectedVoice(scan.voices?.[0]?.file || '');
        stopVoice();
        let savedIdle = '';
        try { savedIdle = localStorage.getItem(idleStorageKey(dir)) || ''; } catch { /* defaults */ }
        const defaults = scan.combination_manifest?.defaults;
        const startupIdle = defaults?.motion || savedIdle;
        idleRef.current = resolveMotionFile(startupIdle, scan.motions) || '';
        setIdleMotion(idleRef.current);
        setIsPlaying(false);

        const canvas = canvasRef.current;
        if (!canvas) {
          setStatusMessage('等待画布准备就绪...');
          return;
        }

        if (!isCubismCoreAvailable()) {
          setStatusMessage('错误: 未找到 Live2DCubismCore 库');
          return;
        }

        acquireCubismFramework();

        let currentRenderer = rendererRef.current;
        if (!currentRenderer) {
          currentRenderer = new ViewerRenderer({ canvas, projectionReferenceSize: PET_REFERENCE_SIZE });
          rendererRef.current = currentRenderer;
          setRenderer(currentRenderer);
          currentRenderer.start();
        }

        const initialW = canvas.clientWidth || window.innerWidth || 500;
        const initialH = canvas.clientHeight || window.innerHeight || 750;
        currentRenderer.resize(initialW, initialH);
        currentRenderer.setGraphics(graphicsRef.current);
        currentRenderer.setTransform({ zoom: scaleRef.current, panX: 0, panY: 0 });

        currentRenderer.setModel(null);
        if (modelRef.current) {
          modelRef.current.disposeModel(currentRenderer.getGL());
          modelRef.current = null;
        }

        setStatusMessage('正在解析 Live2D 网格与贴图...');
        const packageStarted = performance.now();
        const loadedPackage = await loadModelPackageFromDisk(dir, scan.model_json_name);
        if (import.meta.env.DEV) {
          console.info(`[startup] package ${Math.round(performance.now() - packageStarted)}ms`);
        }

        if (generation !== loadGeneration.current) { loadedPackage.dispose(); return; }
        setStatusMessage('正在创建模型渲染实例...');
        const wrapperStarted = performance.now();
        const modelWrapper = new Live2DModelWrapper();
        await modelWrapper.init(
          currentRenderer.getGL(),
          loadedPackage,
          canvas.width || 500,
          canvas.height || 750
        );
        if (import.meta.env.DEV) {
          console.info(`[startup] cubism init ${Math.round(performance.now() - wrapperStarted)}ms`);
        }

        if (generation !== loadGeneration.current) {
          modelWrapper.disposeModel(currentRenderer.getGL());
          return;
        }

        const faceParameterIds = new Set(['ParamTear', 'ParamCheek', 'ParamCheek2']);
        setFaceParameters(modelWrapper.getParameters()
          .filter(parameter => faceParameterIds.has(parameter.id))
          .map(parameter => ({ id: parameter.id, min: parameter.min, max: parameter.max,
            defaultValue: parameter.defaultValue, value: parameter.defaultValue })));

        // Install the game's initial pose on every model load, before showing it.
        if (defaults) {
          try {
            const readMotion = (file: string) => isCustomAsset(file)
              ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
              : invoke<ArrayBuffer>('read_package_file', { packageDir: dir, relativePath: file });
            const readExpression = (file: string) => isCustomAsset(file)
              ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
              : invoke<ArrayBuffer>('read_package_file', { packageDir: scan.shared_resources_dir || dir, relativePath: file });
            const [idleBytes, expBytes] = await Promise.all([readMotion(idleRef.current), readExpression(defaults.expression)]);
            if (generation !== loadGeneration.current) { modelWrapper.disposeModel(currentRenderer.getGL()); return; }
            modelWrapper.setIdleMotion(new Uint8Array(idleBytes).buffer);
            if (!modelWrapper.getExpressionManager().applyExpression(new Uint8Array(expBytes).buffer, defaults.expression, '默认表情')) {
              throw new Error('默认表情解析失败');
            }
            setExpression(defaults.expression);
          } catch (err) {
            modelWrapper.disposeModel(currentRenderer.getGL());
            throw err;
          }
        }

        modelWrapper.getMotionManager().setStateCallback((state) => {
          if (state === 'idle') {
            setIsPlaying(false);
            setStatusMessage('动作结束，保持身体姿势并叠加待机');
          }
        });

        const previousCharacter = loadedCharacterRef.current;
        let themeWarning = '';
        if (previousCharacter && previousCharacter !== scan.character.id && scan.character.themeId !== getTheme().id) {
          try { await switchTheme(scan.character.themeId); }
          catch (reason) { themeWarning = `；主题未切换：${String(reason)}`; }
          if (generation !== loadGeneration.current) { modelWrapper.disposeModel(currentRenderer.getGL()); return; }
        }
        const expressionNames = new Map((loadedPackage.model3Json.FileReferences.Expressions ?? [])
          .map(e => [e.File.replace(/\\/g, '/'), e.Name]));
        setExpressions((scan.expressions ?? []).map(e => ({ ...e, name: expressionNames.get(e.file) || e.name })));
        const available = availableCombinations(scan.combination_manifest, scan.motions, scan.expressions ?? [], scan.voices ?? []);
        combinationsRef.current = available;
        setCombinations(available);
        characterNameRef.current = scan.character.name || scan.combination_manifest?.characterName || '角色';
        loadedCharacterRef.current = scan.character.id;
        setCharacter(scan.character);
        setHasTouchMap(scan.touch_regions.length > 0);
        setTouchRegions(scan.touch_regions);
        currentRenderer.setModel(modelWrapper);
        currentRenderer.setTouchRegions(scan.touch_regions);
        const drawableIds = currentRenderer.getTouchDrawableIds();
        setTouchDrawableIds(drawableIds);
        setTouchMeshSelection('');
        currentRenderer.setTouchMeshSelection(null);
        try {
          const config = await invoke<{ regions?: Record<string, string[]> }>('read_touch_combinations', { characterId: scan.character.id });
          touchCombinationConfigRef.current = config.regions || {};
        } catch { touchCombinationConfigRef.current = {}; }
        frameBaselineRef.current = currentRenderer.totalFrames;
        modelRef.current = modelWrapper;
        // An imported track lives in custom/<id>/bgm and takes precedence over the
        // game's own music folder, which is normally empty for these characters.
        const importedBgm = scan.custom_bgm;
        setBgmBuiltin((scan.music?.length ?? 0) > 0);
        setOfficialCombinationCount(scan.official_combination_count ?? 0);
        setEntryCombination(scan.entry_combination ?? '');
        setBgmCustom(Boolean(importedBgm));
        // Imported music plays at reduced gain: built-in tracks were mastered quieter.
        if (importedBgm && scan.custom_bgm_dir) bgm.start(scan.custom_bgm_dir, [importedBgm], CUSTOM_BGM_GAIN);
        else bgm.start(scan.bgm_resources_dir || scan.shared_resources_dir || dir, scan.music ?? []);
        setPetBounds(modelWrapper.getViewportBounds());
        currentRenderer.setGraphics(graphicsRef.current);
        setGraphicsInfo(currentRenderer.getGraphicsInfo());

        setStatusMessage(`就绪! 识别到 ${scan.motions.length} 个动作${themeWarning}`);
        // Persist only after installation succeeds; preference failures do not fail the model.
        void invoke('remember_model_character', { dir }).catch(error => {
          console.warn('保存上次角色失败:', error);
          if (generation === loadGeneration.current) setStatusMessage(`模型已加载，但保存上次角色失败: ${String(error)}`);
        });
        if (!defaults) idleStarterRef.current();
        const greetingDir = dir.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
        if (greetedModelDirRef.current !== greetingDir) {
          // Characters whose official combination list is empty may still have a
          // user-chosen entry combination stored in custom/<id>/entry-combination.json.
          const preferredStartup = scan.character.startupCombinationId
            || ((scan.official_combination_count ?? 0) === 0 ? scan.entry_combination ?? '' : '');
          const greeting = previousCharacter && previousCharacter === scan.character.id
            ? randomCombination(available.filter(c => scan.character.costumeCombinationIds.includes(c.id)), '')
            : available.find(c => c.id === preferredStartup);
          greetedModelDirRef.current = greetingDir;
          if (greeting) {
            combinationScopeRef.current = greeting.systemEvents.length ? 'system' : 'character';
            setCombinationScope(combinationScopeRef.current);
            startupGreetingRef.current(greeting.id);
          }
        }
      } catch (err: unknown) {
        if (generation !== loadGeneration.current) return;
        console.error('加载模型失败:', err);
        setStatusMessage(`加载失败: ${String(err)}`);
      } finally {
        if (generation === loadGeneration.current) {
          setIsModelLoading(false);
          // Kept until the pet has painted the new model (see waitForPaintedModel).
          waitForPaintedModel(0);
        }
      }
    },
    []
  );

  // 画布挂载准备好后自动加载模型
  const handleCanvasReady = useCallback(
    (canvas: HTMLCanvasElement) => {
      canvasRef.current = canvas;
      const generation = loadGeneration.current;
      void invoke<string>('find_startup_model').then(dir => {
        if (canvasRef.current === canvas && generation === loadGeneration.current) void loadModelFromDirectory(dir);
      }).catch(() => {
        void invoke<ModelChoice[]>('list_models').then(list => {
          setAvailableModels(list);
          if (list.length === 0) {
            dismissSplash();
            setStatusMessage('HoloPet尚未导入角色');
            setDialogue({
              name: 'HoloPet',
              text: 'HoloPet尚未导入角色',
              revision: ++dialogueRevision.current,
            });
          }
        }).catch(err => {
          dismissSplash();
          setStatusMessage(`默认模型加载失败: ${String(err)}`);
        });
      });
    },
    [loadModelFromDirectory]
  );

  const handleCanvasDestroy = useCallback(() => {
    loadGeneration.current++;
    canvasRef.current = null;
  }, []);

  const voiceMime = (file: string): string => {
    const extension = file.split('.').pop()?.toLowerCase();
    if (extension === 'mp3') return 'audio/mpeg';
    if (extension === 'ogg') return 'audio/ogg';
    if (extension === 'm4a') return 'audio/mp4';
    if (extension === 'aac') return 'audio/aac';
    if (extension === 'flac') return 'audio/flac';
    return 'audio/wav';
  };

  const stopVoice = useCallback(() => {
    advancedCombinationManager.current.stop();
    voiceGeneration.current++;
    if (voiceFinishTimerRef.current !== null) window.clearTimeout(voiceFinishTimerRef.current);
    voiceFinishTimerRef.current = null;
    voiceQueueRef.current = [];
    if (voiceFrameRef.current !== null) cancelAnimationFrame(voiceFrameRef.current);
    voiceFrameRef.current = null;
    const audio = voiceAudioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
    voiceUrlRef.current = null;
    modelRef.current?.setLipSyncValue(null);
    setVoicePageText(null);
    setIsVoicePlaying(false);
    setVoiceProgress(0);
  }, []);

  const handlePlayVoice = useCallback(async (targetFile: string, prepared?: {
    bytes: ArrayBuffer | number[]; isCurrent: () => boolean; onStarted: (audio: HTMLAudioElement) => void; lipSync: boolean;
    onEnded?: () => void;
  }, dialogueText?: string, sequence: string[] = [], display: 'dialogue' | 'binder' | 'none' = 'dialogue') => {
    if (!targetFile) return;
    const model = modelRef.current;
    if (!model) return;
    stopVoice();
    voiceQueueRef.current = (Array.isArray(sequence) ? sequence : []).filter(file => file && file !== targetFile);
    if (!prepared && display === 'binder') {
      setVoicePageText({ file: targetFile, text: dialogueText || '' });
      setDialogue(null);
    } else {
      setVoicePageText(null);
      if (display !== 'dialogue') setDialogue(null);
    }
    if (!prepared && display === 'dialogue') {
      const entry = combinationsRef.current.find(c => c.voice === targetFile);
      setDialogue({ name: characterNameRef.current,
        text: dialogueText || entry?.text || '（この音声の原文は登録されていません）', revision: ++dialogueRevision.current });
    }
    const currentGeneration = ++voiceGeneration.current;
    try {
      setStatusMessage(`加载语音: ${targetFile}...`);
      const audio = voiceAudioRef.current || new Audio();
      voiceAudioRef.current = audio;
      audio.ontimeupdate = () => {
        if (currentGeneration !== voiceGeneration.current) return;
        const duration = audio.duration;
        setVoiceProgress(Number.isFinite(duration) && duration > 0
          ? Math.max(0, Math.min(1, audio.currentTime / duration)) : 0);
      };
      audio.volume = voiceVolume * bgm.masterVolume;
      audio.loop = false;
      audio.preload = 'auto';
      if (!voiceContextRef.current) {
        const Context = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Context) {
          voiceContextRef.current = new Context();
          voiceSourceRef.current = voiceContextRef.current.createMediaElementSource(audio);
          voiceAnalyserRef.current = voiceContextRef.current.createAnalyser();
          voiceAnalyserRef.current.fftSize = 1024;
          voiceAnalyserRef.current.smoothingTimeConstant = 0.7;
          voiceSourceRef.current.connect(voiceAnalyserRef.current);
          voiceAnalyserRef.current.connect(voiceContextRef.current.destination);
        }
      }
      await voiceContextRef.current?.resume();
      if (currentGeneration !== voiceGeneration.current || (prepared && !prepared.isCurrent())) return;
      const analyser = voiceAnalyserRef.current;
      const samples = analyser ? new Uint8Array(analyser.fftSize) : null;
      let smoothed = 0;
      const sampleLipSync = () => {
        if (currentGeneration !== voiceGeneration.current) return;
        if (analyser && samples && (!prepared || prepared.lipSync)) {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) {
            const centered = (sample - 128) / 128;
            sum += centered * centered;
          }
          const rms = Math.sqrt(sum / samples.length);
          const target = Math.max(0, Math.min(1, (rms - 0.012) * 18));
          const rate = target > smoothed ? 0.48 : 0.18;
          smoothed += (target - smoothed) * rate;
          model.setLipSyncValue(smoothed);
        }
        voiceFrameRef.current = requestAnimationFrame(sampleLipSync);
      };
      const playSegment = async (file: string, first: boolean) => {
        const bytes: ArrayBuffer | number[] = first && prepared ? prepared.bytes : file.replace(/\\/g, '/').startsWith('custom/')
          ? await invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
          : await invoke<ArrayBuffer>('read_package_file', {
            packageDir: sharedResourcesDirRef.current || modelDirRef.current,
            relativePath: file,
          });
        if (currentGeneration !== voiceGeneration.current || (prepared && !prepared.isCurrent())) return;
        if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
        const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: voiceMime(file) }));
        voiceUrlRef.current = url;
        audio.src = url;
        setVoiceProgress(0);
        audio.onended = () => {
          if (currentGeneration !== voiceGeneration.current) return;
          if (voiceUrlRef.current === url) {
            URL.revokeObjectURL(url);
            voiceUrlRef.current = null;
          }
          const next = voiceQueueRef.current.shift();
          if (next) {
            void playSegment(next, false).catch(error => {
              if (currentGeneration !== voiceGeneration.current) return;
              console.error('播放语音片段失败:', error);
              stopVoice();
              setStatusMessage(`语音播放失败: ${String(error)}`);
            });
            return;
          }
          model.setLipSyncValue(null);
          prepared?.onEnded?.();
          setVoiceProgress(1);
          setVoicePageText(null);
          setStatusMessage('语音播放完成');
          if (voiceFrameRef.current !== null) cancelAnimationFrame(voiceFrameRef.current);
          voiceFrameRef.current = null;
          voiceFinishTimerRef.current = window.setTimeout(() => {
            if (currentGeneration === voiceGeneration.current) setIsVoicePlaying(false);
            voiceFinishTimerRef.current = null;
          }, 420);
        };
        await audio.play();
        if (currentGeneration !== voiceGeneration.current || (prepared && !prepared.isCurrent())) return;
        if (first) {
          if (prepared) prepared.onStarted(audio);
          setSelectedVoice(targetFile);
          setStatusMessage(`播放语音: ${targetFile}`);
          sampleLipSync();
        }
        setIsVoicePlaying(true);
      };
      await playSegment(targetFile, true);
    } catch (err) {
      if (currentGeneration !== voiceGeneration.current) return;
      console.error('播放语音失败:', err);
      stopVoice();
      setStatusMessage(`语音播放失败: ${String(err)}`);
    }
  }, [stopVoice, voiceVolume, bgm.masterVolume]);

  // 释放资源
  useEffect(() => {
    return () => {
      stopVoice();
      void voiceContextRef.current?.close();
      loadGeneration.current++;
      modelRef.current = null;
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
      releaseCubismFramework();
    };
  }, [stopVoice]);

  // Manual actions always play once; idle is an independent relative layer.
  const handlePlayMotion = async (targetFile: string, preparedBytes?: ArrayBuffer | number[]) => {
    const model = modelRef.current;
    if (!model || !targetFile) return;
    const request = ++motionRequest.current;
    try {
      const bytes: ArrayBuffer | number[] = preparedBytes ?? await (isCustomAsset(targetFile)
        ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: targetFile })
        : invoke<ArrayBuffer>('read_package_file', { packageDir: modelDirRef.current, relativePath: targetFile }));
      if (modelRef.current !== model || request !== motionRequest.current) return;
      model.beginAction();
      if (!model.getMotionManager().playMotion(new Uint8Array(bytes).buffer, targetFile, targetFile, false)) {
        throw new Error('动作解析失败');
      }
      setSelectedMotion(targetFile);
      setIsPlaying(true);
      setStatusMessage(`正在播放: ${targetFile}`);
    } catch (err) {
      if (request === motionRequest.current) setStatusMessage(`播放失败: ${String(err)}`);
    }
  };

  const idleRequest = useRef(0);
  const startIdle = async () => {
    const model = modelRef.current;
    const file = idleRef.current;
    const request = ++idleRequest.current;
    if (!model) return;
    if (!file) { model.setIdleMotion(null); return; }
    try {
      const bytes: ArrayBuffer | number[] = await (isCustomAsset(file)
        ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
        : invoke<ArrayBuffer>('read_package_file', { packageDir: modelDirRef.current, relativePath: file }));
      if (request !== idleRequest.current || model !== modelRef.current || file !== idleRef.current) return;
      model.setIdleMotion(new Uint8Array(bytes).buffer);
      setStatusMessage(`待机叠加已就绪: ${file}`);
    } catch (err) {
      if (request === idleRequest.current) setStatusMessage(`待机加载失败: ${String(err)}`);
    }
  };
  idleStarterRef.current = () => { void startIdle(); };

  const handleExpressionChange = async (file: string, preparedBytes?: ArrayBuffer | number[]) => {
    const model = modelRef.current;
    if (!model || (file && !expressions.some(e => e.file === file))) return;
    const request = ++expressionRequest.current;
    if (!file) {
      model.getExpressionManager().clearExpression();
      setExpression('');
      setStatusMessage('已清除表情');
      return;
    }
    try {
      const bytes = preparedBytes ?? await (isCustomAsset(file)
        ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
        : invoke<ArrayBuffer>('read_package_file', { packageDir: sharedResourcesDirRef.current || modelDirRef.current, relativePath: file }));
      if (request !== expressionRequest.current || model !== modelRef.current) return;
      const name = expressions.find(e => e.file === file)!.name;
      if (!model.getExpressionManager().applyExpression(new Uint8Array(bytes).buffer, file, name)) {
        throw new Error('表情解析失败');
      }
      setExpression(file);
      setStatusMessage(`当前表情: ${name}`);
    } catch (err) {
      if (request === expressionRequest.current) setStatusMessage(`表情加载失败: ${String(err)}`);
    }
  };

  const cancelPendingCombination = () => {
    combinationRequest.current++;
    setCombinationLoading(false);
    // Cancel a preparing combination's audio too; ordinary playback controls stay independent.
    if (combinationLoading) stopVoice();
  };

  const handleCombination = async (id: string) => {
    const entry = combinationsRef.current.find(c => c.id === id);
    const model = modelRef.current;
    if (!entry || !model) return;
    const request = ++combinationRequest.current;
    motionRequest.current++;
    expressionRequest.current++;
    stopVoice();
    setCombinationLoading(true);
    const isCurrent = () => request === combinationRequest.current && model === modelRef.current;
    try {
      if (entry.timeline) {
        const readVoice = entry.voice.replace(/\\/g, '/').startsWith('custom/')
          ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: entry.voice })
          : invoke<ArrayBuffer>('read_package_file', {
            packageDir: sharedResourcesDirRef.current || modelDirRef.current,
            relativePath: entry.voice,
          });
        const eventFiles = [...new Set(entry.timeline.events.map(event => event.file))];
        const prepared = await Promise.all([
          readVoice,
          ...eventFiles.map(file => {
            const isMotion = entry.timeline!.events.some(event => event.type === 'motion' && event.file === file);
            return invoke<ArrayBuffer>('read_package_file', {
              packageDir: isMotion ? modelDirRef.current : sharedResourcesDirRef.current || modelDirRef.current,
              relativePath: file,
            });
          }),
        ]);
        if (!isCurrent()) return;
        const voiceBytes = prepared[0];
        const eventBytes = new Map(eventFiles.map((file, index) => [file, prepared[index + 1]]));
        await handlePlayVoice(entry.voice, {
          bytes: voiceBytes,
          isCurrent,
          lipSync: entry.lipSync,
          onStarted: audio => {
            setCombination(entry.id);
            lastCombinationRef.current = entry.id;
            setDialogue({ name: characterNameRef.current, text: entry.text, revision: ++dialogueRevision.current });
            advancedCombinationManager.current.start(audio, entry.timeline!, {
              playMotion: file => { void handlePlayMotion(file, eventBytes.get(file)); },
              playExpression: file => { void handleExpressionChange(file, eventBytes.get(file)); },
              setParameter: (parameterId, value) => {
                const index = model.getParameters().findIndex(parameter => parameter.id === parameterId);
                if (index < 0) return;
                const info = model.getParameters()[index];
                const nextValue = Math.max(info.min, Math.min(info.max, value));
                model.setParameter(index, nextValue);
                faceParameterUiPending.current.set(parameterId, nextValue);
                const now = performance.now();
                if (now - faceParameterUiUpdateAt.current >= 120) {
                  faceParameterUiUpdateAt.current = now;
                  const pending = new Map(faceParameterUiPending.current);
                  faceParameterUiPending.current.clear();
                  setFaceParameters(current => current.map(parameter => pending.has(parameter.id)
                    ? { ...parameter, value: pending.get(parameter.id)! } : parameter));
                }
              },
            });
          },
          onEnded: () => {
            advancedCombinationManager.current.stop();
            const pending = new Map(faceParameterUiPending.current);
            faceParameterUiPending.current.clear();
            if (pending.size) setFaceParameters(current => current.map(parameter => pending.has(parameter.id)
              ? { ...parameter, value: pending.get(parameter.id)! } : parameter));
          },
        }, undefined, [], 'dialogue');
        return;
      }
      const readMotion = (file: string) => isCustomAsset(file)
        ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
        : invoke<ArrayBuffer>('read_package_file', { packageDir: modelDirRef.current, relativePath: file });
      const readShared = (file: string) => isCustomAsset(file)
        ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
        : invoke<ArrayBuffer>('read_package_file', { packageDir: sharedResourcesDirRef.current || modelDirRef.current, relativePath: file });
      const readVoice = (file: string) => file.replace(/\\/g, '/').startsWith('custom/')
        ? invoke<ArrayBuffer>('read_runtime_file', { relativePath: file })
        : readShared(file);
      const [motionBytes, expressionBytes, voiceBytes] = await Promise.all([readMotion(entry.motion), readShared(entry.expression), readVoice(entry.voice)]);
      if (!isCurrent()) return;
      // Prepare all three resources before starting any part of the combination.
      const motionBuffer = new Uint8Array(motionBytes).buffer;
      const expressionBuffer = new Uint8Array(expressionBytes).buffer;
      const motionJson = JSON.parse(new TextDecoder().decode(motionBuffer));
      const expressionJson = JSON.parse(new TextDecoder().decode(expressionBuffer));
      if (!Array.isArray(motionJson.Curves) || !Array.isArray(expressionJson.Parameters)) throw new Error('组合动作或表情格式不正确');
      await handlePlayVoice(entry.voice, { bytes: voiceBytes, isCurrent, lipSync: entry.lipSync, onStarted: () => {
        model.beginAction();
        if (!model.getMotionManager().playMotion(motionBuffer, entry.motion, entry.name, false)) throw new Error('组合动作解析失败');
        // A combo selects one expression, without carrying a previous expression's fade overlap.
        model.getExpressionManager().clearExpression();
        if (!model.getExpressionManager().applyExpression(expressionBuffer, entry.expression, entry.name)) throw new Error('组合表情解析失败');
        setExpression(entry.expression);
        setSelectedMotion(entry.motion);
        setIsPlaying(true);
        setCombination(entry.id);
        lastCombinationRef.current = entry.id;
        setDialogue({ name: characterNameRef.current, text: entry.text, revision: ++dialogueRevision.current });
      } });
    } catch (err) {
      if (isCurrent()) setStatusMessage(`组合播放失败: ${String(err)}`);
    } finally {
      if (isCurrent()) setCombinationLoading(false);
    }
  };

  // Temporary touch behavior: every mapped, visible ArtMesh uses one of the
  // ten extracted "一言" combinations. The same path keeps motion, expression,
  // voice and dialogue synchronized with the existing random-play control.
  const handleTouchLine = (part?: string) => {
    const configured = part ? touchCombinationConfigRef.current[part] : undefined;
    const candidates = configured?.length
      ? combinationsRef.current.filter(entry => configured.includes(entry.id))
      : combinationsRef.current.filter(entry => /^一言(?:[1-9]|10)$/.test(entry.name));
    const chosen = randomCombination(candidates, lastCombinationRef.current);
    if (chosen) void handleCombination(chosen.id);
  };

  startupGreetingRef.current = id => { void handleCombination(id); };

  const handleResetPose = () => {
    motionRequest.current++;
    modelRef.current?.resetBodyPose();
    setIsPlaying(false);
    setStatusMessage('已重置默认身体姿势，继续叠加待机');
  };

  const handleIdleChange = (file: string) => {
    if (file && !motions.some(m => m.file === file)) return;
    idleRef.current = file;
    setIdleMotion(file);
    try { localStorage.setItem(idleStorageKey(modelDirRef.current), file); }
    catch { setStatusMessage('待机选择无法保存，下次启动将恢复默认'); }
    void startIdle();
    if (!file) setStatusMessage('已关闭待机动画，保留身体姿势和自动眨眼');
  };

  const handleGraphicsChange = (patch: Partial<GraphicsSettings>) => {
    const next = normalizeGraphics({ ...graphicsRef.current, ...patch });
    try {
      rendererRef.current?.setGraphics(next);
      graphicsRef.current = next;
      setGraphics(next);
      if (rendererRef.current) setGraphicsInfo(rendererRef.current.getGraphicsInfo());
      try { localStorage.setItem(GRAPHICS_KEY, JSON.stringify(next)); }
      catch { setStatusMessage('图形设置已生效，但无法保存'); }
    } catch (err) { setStatusMessage(`图形设置失败: ${String(err)}`); }
  };

  // Browse for an external model folder.
  const handlePickFolder = async () => {
    try {
      const selected: string | null = await invoke('pick_model_folder');
      if (selected) {
        setModelDir(selected);
        loadModelFromDirectory(selected);
      }
    } catch (err) {
      setStatusMessage(`选择文件夹失败: ${String(err)}`);
    }
  };

  // 缩放调整
  const handleScaleChange = (newScale: number) => {
    if (!Number.isFinite(newScale)) return;
    newScale = Math.min(8, Math.max(2, newScale));
    scaleRef.current = newScale;
    setScale(newScale);
    try { localStorage.setItem(PET_SCALE_KEY, String(newScale)); }
    catch { setStatusMessage('缩放已生效，但无法保存缩放比例'); }
  };

  // 置顶切换
  const handleToggleAlwaysOnTop = async () => {
    if (pinBusy) return;
    setPinBusy(true);
    const next = !alwaysOnTop;
    try {
      const appWindow = getCurrentWindow();
      await appWindow.setAlwaysOnTop(next);
      setAlwaysOnTop(await appWindow.isAlwaysOnTop());
    } catch (err) {
      console.error('切换窗口置顶失败:', err);
      setStatusMessage(`置顶切换失败: ${String(err)}`);
    } finally {
      setPinBusy(false);
    }
  };

  // 原生拖动窗口
  const handleDragStart = (e: React.PointerEvent) => {
    const target = e.target;
    if (
      e.button === 0 &&
      target instanceof HTMLElement &&
      !target.closest('button, input, select, textarea')
    ) {
      const part = rendererRef.current?.hitTestTouchRegion(e.clientX, e.clientY);
      if (!part) return;
      setClickedPart(part);
      touchPressRef.current = { pointerId: e.pointerId, x: e.screenX, y: e.screenY, part, dragged: false };
      startWindowDrag(e, error => setStatusMessage(`移动窗口失败: ${error}`));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    const press = touchPressRef.current;
    touchPressRef.current = null;
    if (!press || press.pointerId !== e.pointerId) return;
    const moved = Math.hypot(e.screenX - press.x, e.screenY - press.y);
    if (press.dragged || moved > 6 || isModelLoading) return;
    const current = rendererRef.current?.hitTestTouchRegion(e.clientX, e.clientY);
    if (current === press.part) handleTouchLine(press.part);
  };

  // Characters that ship without game music can import exactly one track. It is
  // stored under custom/<id>/bgm, so it stays visibly separate from shared/music.
  const handleImportBgm = async () => {
    if (!character) { setStatusMessage('还没有加载角色，无法导入 BGM'); return; }
    try {
      const source = await invoke<string | null>('pick_audio_file');
      if (!source) return;
      const installed = await invoke<{ dir: string; file: string; name: string }>('install_custom_bgm', {
        characterId: character.id, sourcePath: source });
      setBgmCustom(true);
      bgm.stop();
      bgm.start(installed.dir, [{ file: installed.file, name: installed.name }], CUSTOM_BGM_GAIN);
      setStatusMessage(`已导入自定义 BGM：${installed.name}`);
    } catch (error) {
      setStatusMessage(`导入 BGM 失败: ${String(error)}`);
    }
  };

  const controlState: ControlState = { modelDir, modelJson, motions, voices, characterVoices, faceParameters, selectedMotion, selectedVoice, dialogue, voicePageText, expressions, expression, combinations, combination, combinationLoading, combinationScope, isPlaying, isVoicePlaying, voiceProgress, scale,
    availableModels, character, hasTouchMap, touchRegions, touchDrawableIds, isModelLoading,
    alwaysOnTop, pinBusy, statusMessage, graphics, graphicsInfo, idleMotion, rememberWindowPosition, clickedPart, showTouchMeshes, touchMeshSelection,
    bgmVolume: bgm.volume, masterVolume: bgm.masterVolume, voiceVolume, bgmTrack: bgm.track, bgmError: bgm.error,
    bgmBuiltin, bgmCustom, officialCombinationCount, entryCombination };
  const stateRef = useRef(controlState);
  stateRef.current = controlState;
  const publishState = async () => { await Promise.all(['controls', 'dialogue', 'floating'].map(label => emitTo(label, CONTROL_STATE, stateRef.current))); };
  useEffect(() => {
    void publishState().catch(err => console.warn('同步控制窗口失败:', err));
  }, [modelDir, modelJson, availableModels, character, hasTouchMap, touchRegions, touchDrawableIds, isModelLoading, motions, voices, characterVoices, faceParameters, selectedMotion, selectedVoice, dialogue, voicePageText, expressions, expression, combinations, combination, combinationLoading, combinationScope, isPlaying, isVoicePlaying, voiceProgress, scale, alwaysOnTop, pinBusy, statusMessage, graphics, graphicsInfo, idleMotion, rememberWindowPosition, clickedPart, showTouchMeshes, touchMeshSelection, voiceVolume, bgm.volume, bgm.masterVolume, bgm.track, bgm.error, bgmBuiltin, bgmCustom, officialCombinationCount, entryCombination]);

  usePetEvent<ControlAction>(CONTROL_ACTION, action => {
    if (isModelLoading && !['sync', 'selectModel', 'selectCharacter', 'refreshModels', 'scale', 'bgmVolume', 'masterVolume', 'voiceVolume', 'pin', 'rememberPosition', 'touchMeshOverlay'].includes(action.type)) return;
    if (['play','reset','playVoice','stopVoice','expression','pick'].includes(action.type)) cancelPendingCombination();
    switch (action.type) {
      case 'selectMotion':
        if (motions.some(m => m.file === action.file)) setSelectedMotion(action.file);
        break;
      case 'selectVoice':
        if (!action.file || voices.some(v => v.file === action.file)) setSelectedVoice(action.file);
        break;
      case 'refreshModels':
        void invoke<ModelChoice[]>('list_models').then(list => {
          setAvailableModels(list);
          if (!modelDirRef.current && list.length > 0) {
            void invoke<string>('find_startup_model')
              .then(dir => loadModelFromDirectory(dir))
              .catch(() => loadModelFromDirectory(list[0].directory));
          }
        }).catch(reason => setStatusMessage(`刷新角色列表失败：${String(reason)}`));
        break;
      case 'selectCharacter': {
        const target = availableModels.find(model => model.character_id === action.id);
        if (target && target.directory !== modelDirRef.current) void loadModelFromDirectory(target.directory);
        break;
      }
      case 'selectModel':
        if (availableModels.some(model => model.directory === action.directory) && action.directory !== modelDirRef.current) {
          loadModelFromDirectory(action.directory);
        }
        break;
      case 'sync':
        if (action.target) void emitTo(action.target, CONTROL_STATE, stateRef.current);
        else void publishState();
        break;
      case 'rememberPosition':
        void invoke('set_remember_window_position', { enabled: action.enabled })
          .then(() => setRememberWindowPosition(action.enabled))
          .catch(err => setStatusMessage(`保存位置记忆设置失败: ${String(err)}`));
        break;
      case 'touchMeshOverlay':
        setShowTouchMeshes(action.enabled);
        if (!action.enabled) {
          setTouchMeshSelection('');
          rendererRef.current?.setTouchMeshSelection(null);
        }
        break;
      case 'touchMeshSelection':
        setTouchMeshSelection(action.id);
        rendererRef.current?.setTouchMeshSelection(action.id || null);
        break;
      case 'touchRegionsUpdated':
        setTouchRegions(action.regions);
        setHasTouchMap(action.regions.length > 0);
        rendererRef.current?.setTouchRegions(action.regions);
        break;
      case 'play': void handlePlayMotion(action.file); break;
      case 'reset': handleResetPose(); break;
      case 'playVoice': void handlePlayVoice(action.file, undefined, action.text, action.files, action.display); break;
      case 'stopVoice': stopVoice(); setStatusMessage('语音已停止'); break;
      case 'pick': void handlePickFolder(); break;
      case 'pin': void handleToggleAlwaysOnTop(); break;
      case 'bgmVolume': bgm.changeVolume(action.value); break;
      case 'importBgm': void handleImportBgm(); break;
      case 'entryCombination': {
        if (!character) break;
        const combinationId = action.id;
        void invoke('set_entry_combination', { characterId: character.id, combinationId: combinationId || null })
          .then(() => {
            setEntryCombination(combinationId);
            if (combinationId) void handleCombination(combinationId);
          })
          .catch(error => setStatusMessage(`保存入场组合失败: ${String(error)}`));
        break;
      }
      case 'masterVolume': bgm.changeMasterVolume(action.value); break;
      case 'voiceVolume':
        setVoiceVolume(Math.max(0, Math.min(1, action.value)));
        if (voiceAudioRef.current) voiceAudioRef.current.volume = Math.max(0, Math.min(1, action.value)) * bgm.masterVolume;
        try { localStorage.setItem(VOICE_VOLUME_KEY, String(Math.max(0, Math.min(1, action.value)))); } catch { /* storage unavailable */ }
        break;
      case 'scale': handleScaleChange(action.value); break;
      case 'graphics': handleGraphicsChange(action.patch); break;
      case 'idle': handleIdleChange(action.file); break;
      case 'expression': void handleExpressionChange(action.file); break;
      case 'faceParameter': {
        const model = modelRef.current;
        const parameterIndex = model?.getParameters().findIndex(item => item.id === action.id) ?? -1;
        const parameter = parameterIndex >= 0 ? model?.getParameters()[parameterIndex] : undefined;
        if (!model || !parameter || !Number.isFinite(action.value)) break;
        const value = Math.max(parameter.min, Math.min(parameter.max, action.value));
        model.setParameter(parameterIndex, value);
        setFaceParameters(current => current.map(item => item.id === action.id ? { ...item, value } : item));
        break;
      }
      case 'resetFaceParameter': {
        const model = modelRef.current;
        const parameterIndex = model?.getParameters().findIndex(item => item.id === action.id) ?? -1;
        if (!model || parameterIndex < 0) break;
        model.resetParameter(parameterIndex);
        setFaceParameters(current => current.map(item => item.id === action.id ? { ...item, value: item.defaultValue } : item));
        break;
      }
      case 'combination': void handleCombination(action.id); break;
      case 'customCombinationAdded': {
        const next = combinationsRef.current.some(item => item.id === action.combination.id)
          ? combinationsRef.current.map(item => item.id === action.combination.id ? action.combination : item)
          : [...combinationsRef.current, action.combination];
        combinationsRef.current = next;
        setCombinations(next);
        const nextScope: CombinationScope = action.combination.timeline ? 'advanced' : 'custom';
        setCombinationScope(nextScope);
        combinationScopeRef.current = nextScope;
        setCombination(action.combination.id);
        break;
      }
      case 'customCombinationDeleted': {
        const next = combinationsRef.current.filter(item => item.id !== action.id);
        combinationsRef.current = next;
        setCombinations(next);
        if (combination === action.id) setCombination('');
        break;
      }
      case 'combinationScope':
        combinationScopeRef.current = action.scope;
        setCombinationScope(action.scope);
        break;
      case 'randomCombination': {
        const chosen = randomCombination(combinationsInScope(combinationsRef.current, combinationScopeRef.current), lastCombinationRef.current);
        if (chosen) void handleCombination(chosen.id);
        break;
      }
    }
  }, publishState);

  return (
    <div className="pet-container">

      {/* Live2D 画布（角色本体区域，支持按住直接拖移桌宠） */}
      <div
        className="pet-canvas-wrap"
        onPointerDown={handleDragStart}
        onPointerMove={event => {
          const press = touchPressRef.current;
          if (press?.pointerId === event.pointerId && Math.hypot(event.screenX - press.x, event.screenY - press.y) > 6) press.dragged = true;
        }}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={() => { touchPressRef.current = null; }}
      >
        <ViewerCanvas
          renderer={renderer}
          background="transparent"
          onCanvasReady={handleCanvasReady}
          onCanvasDestroy={handleCanvasDestroy}
          showTouchMeshes={showTouchMeshes}
          interactive={false}
        />
      </div>
      {isModelLoading && (
        <div className="pet-model-loading" role="status" aria-label="正在加载模型">
          <img className="pet-model-loading-shadow" src={commonUiAssets.shadow} alt="" />
          <div className="pet-model-loading-mask" style={{ maskImage: `url("${commonUiAssets.polygon}")` }}>
            <img className="pet-model-loading-circle" src={commonUiAssets.circle} alt="" />
          </div>
        </div>
      )}
    </div>
  );
};
