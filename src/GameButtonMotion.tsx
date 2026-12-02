import { useEffect } from 'react';
import { theme, useTheme } from './theme';
import { trackDuration, trackFrames } from './uiMotion';
import { playUiSound } from './uiSounds';

export function GameButtonMotion() {
  const { revision } = useTheme();
  // Sound listeners are global UI behavior, not part of the replaceable theme.
  useEffect(() => {
    const down = (event: Event) => {
      if (event instanceof PointerEvent && event.button !== 0) return;
      if (event instanceof KeyboardEvent && (event.repeat || ![' ', 'Enter'].includes(event.key))) return;
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (!button || button.disabled || button.classList.contains('pet-orb-move')) return;
      // The advanced editor is a conventional desktop tool; its controls do
      // not use the game's sound or press animation layer.
      if (button.closest('.ace-app')) return;
      playUiSound(button.classList.contains('pet-orb') && button.classList.contains('open') ? 'back' : 'tap');
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', down, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', down, true);
    };
  }, []);
  useEffect(() => {
    const running = new Map<HTMLElement, Animation>();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let pressed: HTMLButtonElement | null = null;
    const cancel = (element: HTMLElement) => {
      running.get(element)?.cancel(); running.delete(element);
    };
    const play = (element: HTMLElement, phase: 'press' | 'release') => {
      cancel(element);
      if (reduced.matches) return;
      const track = theme.motion[phase];
      const animation = element.animate(trackFrames(track, 'transform'), {
        duration: trackDuration(track) * 1000, fill: phase === 'press' ? 'forwards' : 'none',
      });
      running.set(element, animation);
      if (phase === 'release') animation.onfinish = () => {
        if (running.get(element) === animation) running.delete(element);
      };
    };
    const down = (event: Event) => {
      if (event instanceof PointerEvent && event.button !== 0) return;
      if (event instanceof KeyboardEvent && (event.repeat || ![' ', 'Enter'].includes(event.key))) return;
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (!button || button.disabled) return;
      if (button.closest('.ace-app')) return;
      // Native window dragging consumes pointerup outside the WebView. Do not
      // leave its move handle held at the press scale after the OS drag ends.
      if (button.classList.contains('pet-orb-move')) return;
      if (pressed && pressed !== button) cancel(pressed);
      pressed = button; play(button, 'press');
    };
    const up = (event: Event) => {
      if (event instanceof KeyboardEvent && ![' ', 'Enter'].includes(event.key)) return;
      if (event instanceof PointerEvent && event.button !== 0) return;
      if (pressed) { play(pressed, 'release'); pressed = null; }
    };
    const reset = () => {
      pressed = null;
      for (const element of running.keys()) cancel(element);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('pointercancel', reset);
    window.addEventListener('blur', reset);
    reduced.addEventListener('change', reset);
    return () => {
      reset();
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointercancel', reset);
      window.removeEventListener('blur', reset);
      reduced.removeEventListener('change', reset);
    };
  }, [revision]);
  return null;
}
