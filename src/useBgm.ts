import { useCallback, useEffect, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import type { VoiceItem } from './petControls';

const KEY = 'pet.bgmVolume.v1';
const MASTER_KEY = 'pet.masterVolume.v1';
const readVolume = (key: string, fallback: number) => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
  } catch { return fallback; }
};
// Game BGM is mastered quieter during import, so an imported track plays at half
// gain by default to match the built-in loudness.
export const CUSTOM_BGM_GAIN = 0.5;

export function useBgm() {
  const [volume, setVolume] = useState(() => readVolume(KEY, 0.15));
  const [masterVolume, setMasterVolume] = useState(() => readVolume(MASTER_KEY, 1));
  const volumeRef = useRef(volume);
  const gainRef = useRef(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const generation = useRef(0);
  const playlistKey = useRef('');
  const startTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [track, setTrack] = useState('');
  const [error, setError] = useState('');

  const stop = useCallback(() => {
    generation.current++;
    playlistKey.current = '';
    if (startTimer.current !== null) clearTimeout(startTimer.current);
    startTimer.current = null;
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
      audioRef.current = null;
    }
    setTrack('');
    setError('');
  }, []);

  const start = useCallback((dir: string, playlist: VoiceItem[], gain = 1) => {
    if (!playlist.length) { stop(); return; }
    gainRef.current = gain;
    const key = `${dir.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase()}|${playlist.map(item => item.file).join('|')}|${gain}`;
    if (playlistKey.current === key && (audioRef.current || startTimer.current !== null)) return;
    stop();
    playlistKey.current = key;
    const token = generation.current;
    let index = 0;
    let firstTrack = true;
    const failed = new Set<number>();
    const play = () => {
      if (token !== generation.current) return;
      const audio = new Audio();
      audioRef.current = audio;
      audio.volume = Math.min(1, volumeRef.current * masterVolume * gainRef.current);
      audio.loop = playlist.length === 1;
      audio.preload = 'auto';
      // Stream through Tauri's range-capable asset protocol, not a huge JSON byte array.
      audio.src = convertFileSrc(`${dir.replace(/\\/g, '/')}/${playlist[index].file}`);
      const currentIndex = index;
      let handledError = false;
      const onError = (reason: string) => {
        if (token !== generation.current || handledError || audioRef.current !== audio) return;
        handledError = true;
        failed.add(currentIndex);
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        setError(`BGM 无法播放：${playlist[currentIndex].name}（${reason}）`);
        if (failed.size === playlist.length) { setTrack(''); return; }
        do { index = (index + 1) % playlist.length; } while (failed.has(index));
        play();
      };
      audio.onerror = () => onError(audio.error?.message || '格式或文件不可用');
      audio.onended = () => {
        if (token !== generation.current) return;
        audio.removeAttribute('src');
        audio.load();
        do { index = (index + 1) % playlist.length; } while (failed.has(index));
        play();
      };
      const beginPlayback = () => {
        startTimer.current = null;
        if (token !== generation.current || audioRef.current !== audio || handledError) return;
        void audio.play().then(() => {
        if (token !== generation.current || audioRef.current !== audio || handledError) { audio.pause(); return; }
        setTrack(playlist[currentIndex].name);
        setError('');
        }).catch(e => onError(String(e)));
      };
      if (firstTrack) {
        firstTrack = false;
        startTimer.current = setTimeout(beginPlayback, 500);
      } else beginPlayback();
    };
    play();
  }, [masterVolume, stop]);

  const changeVolume = useCallback((value: number) => {
    if (!Number.isFinite(value)) return;
    value = Math.max(0, Math.min(1, value));
    volumeRef.current = value;
    setVolume(value);
    if (audioRef.current) audioRef.current.volume = Math.min(1, value * masterVolume * gainRef.current);
    try { localStorage.setItem(KEY, String(value)); } catch { /* volume still works */ }
  }, [masterVolume]);
  const changeMasterVolume = useCallback((value: number) => {
    if (!Number.isFinite(value)) return;
    value = Math.max(0, Math.min(1, value));
    setMasterVolume(value);
    if (audioRef.current) audioRef.current.volume = Math.min(1, volumeRef.current * value * gainRef.current);
    try { localStorage.setItem(MASTER_KEY, String(value)); } catch { /* volume still works */ }
  }, []);
  useEffect(() => stop, [stop]);
  return { volume, masterVolume, track, error, start, stop, changeVolume, changeMasterVolume };
}
