import { useEffect, useRef } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { GraphicsSettings, GraphicsInfo } from './viewer/graphics';
import type { VoiceCombination, CombinationScope } from './combinations';
import type { TouchRegion } from './touchRegions';

export const CONTROL_ACTION = 'pet-control-action';
export const CONTROL_STATE = 'pet-control-state';
export const CONTROL_VISIBILITY = 'pet-control-visibility';
// Character zoom is expressed in reference units: 4 is the new 100% default
// (it used to be the slider's 400% maximum), 2..8 spans the 50%..200% range.
export const DEFAULT_SCALE = 4;

export interface MotionItem { file: string; name: string }
export interface VoiceItem { file: string; name: string }
export interface CharacterVoiceEntry { id: string; title: string; text: string; file: string; files?: string[] }
export interface CharacterVoiceGroup { id: string; name: string; order: number; voices: CharacterVoiceEntry[] }
export interface ModelChoice { directory: string; label: string; character_id: string; character_name: string; preview_path?: string }
export interface CharacterProfile {
  version: number; id: string; name: string; themeId: string; defaultModel: string;
  touchMap: string; startupCombinationId: string; costumeCombinationIds: string[];
}
export interface FaceParameterControl { id: string; min: number; max: number; defaultValue: number; value: number }
export interface ControlState {
  character: CharacterProfile | null;
  hasTouchMap: boolean;
  touchRegions: TouchRegion[];
  touchDrawableIds: string[];
  isModelLoading: boolean;
  modelDir: string;
  modelJson: string;
  availableModels: ModelChoice[];
  motions: MotionItem[];
  voices: VoiceItem[];
  selectedMotion: string;
  selectedVoice: string;
  dialogue: { name: string; text: string; revision: number } | null;
  voicePageText: { file: string; text: string } | null;
  expressions: MotionItem[];
  expression: string;
  combinations: VoiceCombination[];
  combination: string;
  combinationLoading: boolean;
  combinationScope: CombinationScope;
  isPlaying: boolean;
  isVoicePlaying: boolean;
  voiceProgress: number;
  scale: number;
  alwaysOnTop: boolean;
  pinBusy: boolean;
  statusMessage: string;
  graphics: GraphicsSettings;
  graphicsInfo: GraphicsInfo | null;
  idleMotion: string;
  rememberWindowPosition: boolean;
  clickedPart: string;
  showTouchMeshes: boolean;
  touchMeshSelection: string;
  bgmVolume: number;
  masterVolume: number;
  voiceVolume: number;
  bgmTrack: string;
  bgmError: string;
  /** Character ships music in shared/music. */
  bgmBuiltin: boolean;
  /** A track was imported into custom/<id>/bgm (only one is allowed). */
  bgmCustom: boolean;
  /** Game combinations only; 0 means the character may pick a custom entry combination. */
  officialCombinationCount: number;
  /** Custom combination played on model load when the official list is empty. */
  entryCombination: string;
  characterVoices: CharacterVoiceGroup[];
  faceParameters: FaceParameterControl[];
}

export type ControlAction =
  | { type: 'sync'; target?: string }
  | { type: 'pick' | 'reset' | 'pin' }
  | { type: 'selectCharacter'; id: string }
  | { type: 'refreshModels' }
  | { type: 'selectModel'; directory: string }
  | { type: 'play'; file: string }
  | { type: 'playVoice'; file: string; files?: string[]; text?: string; display?: 'dialogue' | 'binder' | 'none' }
  | { type: 'selectMotion' | 'selectVoice'; file: string }
  | { type: 'stopVoice' }
  | { type: 'scale'; value: number }
  | { type: 'bgmVolume'; value: number }
  | { type: 'importBgm' }
  | { type: 'entryCombination'; id: string }
  | { type: 'masterVolume' | 'voiceVolume'; value: number }
  | { type: 'graphics'; patch: Partial<GraphicsSettings> }
  | { type: 'idle'; file: string }
  | { type: 'expression'; file: string }
  | { type: 'faceParameter'; id: string; value: number }
  | { type: 'resetFaceParameter'; id: string }
  | { type: 'combination'; id: string }
  | { type: 'customCombinationAdded'; combination: VoiceCombination }
  | { type: 'customCombinationDeleted'; id: string }
  | { type: 'randomCombination' }
  | { type: 'combinationScope'; scope: CombinationScope }
  | { type: 'rememberPosition'; enabled: boolean }
  | { type: 'touchMeshOverlay'; enabled: boolean }
  | { type: 'touchMeshSelection'; id: string }
  | { type: 'touchRegionsUpdated'; regions: TouchRegion[] };
// Keep graphics and idle selection on the character window, the state owner.

// Async listener registration must also clean up if unmounted before it resolves.
export function usePetEvent<T>(name: string, handler: (payload: T) => void,
  onReady?: () => void | Promise<void>) {
  const handlerRef = useRef(handler);
  const readyRef = useRef(onReady);
  handlerRef.current = handler;
  readyRef.current = onReady;
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void listen<T>(name, event => {
      if (!disposed) handlerRef.current(event.payload);
    }).then(async stop => {
      if (disposed) { stop(); return; }
      unlisten = stop;
      await readyRef.current?.();
    }).catch(error => console.error(`窗口通信失败 (${name})`, error));
    return () => { disposed = true; unlisten?.(); };
  }, [name]);
}
