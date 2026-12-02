import { commonUiAssets } from './commonUiAssets';

type UiSound = 'tap' | 'back';

// Keep each short playback alive until it finishes, independently of theme effects.
const playing = new Set<HTMLAudioElement>();

const inlineSources: Record<UiSound, string> = {
  tap: commonUiAssets.tapSource,
  back: commonUiAssets.backSource,
};

// Web Audio comes first. The inlined WAV is decoded once and played from an
// AudioBuffer, so playback does not depend on the WebView's <audio> pipeline, its
// media/codec components or the autoplay policy — the three things that made the
// click sound work on the build machine and vanish on another one.
let context: AudioContext | null = null;
const buffers = new Map<UiSound, AudioBuffer>();
const decoding = new Map<UiSound, Promise<AudioBuffer | null>>();
const unusable = new Set<UiSound>();

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (context) return context;
  const AudioContextCtor = window.AudioContext
    || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;
  try { context = new AudioContextCtor(); }
  catch { context = null; }
  return context;
}

function inlineBytes(sound: UiSound): ArrayBuffer | null {
  const source = inlineSources[sound];
  if (!source.startsWith('data:')) return null;
  const comma = source.indexOf(',');
  if (comma < 0) return null;
  try {
    const binary = atob(source.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes.buffer.slice(0) as ArrayBuffer;
  } catch { return null; }
}

function decode(sound: UiSound): Promise<AudioBuffer | null> {
  const cached = decoding.get(sound);
  if (cached) return cached;
  const audio = audioContext();
  const data = inlineBytes(sound);
  if (!audio || !data) return Promise.resolve(null);
  // A suspended context can still decode, so this runs before the first click.
  const task = audio.decodeAudioData(data).then(buffer => {
    buffers.set(sound, buffer);
    return buffer;
  }).catch(() => {
    unusable.add(sound);
    return null;
  });
  decoding.set(sound, task);
  return task;
}

void decode('tap');
void decode('back');

function volume(): number {
  try {
    const raw = localStorage.getItem('pet.masterVolume.v1');
    if (raw === null || raw.trim() === '') return 1;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
  } catch { return 1; }
}

function packagedSource(sound: UiSound): string {
  return sound === 'tap'
    ? '/sounds/se_sys_cmn_pkg-tap.wav'
    : '/sounds/se_sys_cmn_pkg-back.wav';
}

function playBuffer(sound: UiSound): Promise<boolean> {
  const audio = audioContext();
  if (!audio || unusable.has(sound)) return Promise.resolve(false);
  const decoded = buffers.get(sound);
  const ready: Promise<AudioBuffer | null> = decoded ? Promise.resolve(decoded) : decode(sound);
  return ready.then(buffer => {
    if (!buffer || !audio) return false;
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = buffer;
    gain.gain.value = volume();
    source.connect(gain).connect(audio.destination);
    source.start(0);
    return true;
  }).catch(() => false);
}

function playHtmlAudio(source: string, sound: UiSound, onRejected?: () => void) {
  const audio = new Audio(source);
  audio.volume = volume();
  playing.add(audio);
  let fallbackStarted = false;
  const release = () => { playing.delete(audio); audio.onended = null; audio.onerror = null; };
  audio.onended = release;
  audio.onerror = () => {
    console.warn(`UI sound failed: ${sound}`, audio.error);
    release();
    if (!fallbackStarted) { fallbackStarted = true; onRejected?.(); }
  };
  void audio.play().catch(error => {
    console.warn(`UI sound playback failed: ${sound}`, error);
    release();
    if (!fallbackStarted) { fallbackStarted = true; onRejected?.(); }
  });
}

function fallback(sound: UiSound) {
  // A WebView that refuses Web Audio: try the file served with the frontend, then
  // the inline data URL as the last resort.
  playHtmlAudio(packagedSource(sound), sound, () => playHtmlAudio(inlineSources[sound], sound));
}

export function playUiSound(sound: UiSound) {
  const audio = audioContext();
  // Called straight from the trusted pointer event, so this counts as the gesture
  // that lets a suspended AudioContext start.
  const resumed = audio && audio.state !== 'running'
    ? audio.resume().catch(() => {})
    : Promise.resolve();
  void resumed.then(() => playBuffer(sound)).then(played => { if (!played) fallback(sound); });
}
