import type { PointerEvent as ReactPointerEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window';
import { retainDirectPointer } from './pointerInput';

let cancelActiveDrag: (() => void) | undefined;
let generation = 0;
// One native position writer per WebView, including across successive gestures.
let positionWrites: Promise<void> = Promise.resolve();

export function startWindowDrag(event: ReactPointerEvent, onError: (error: string) => void, nativeMouse = false) {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  cancelActiveDrag?.();
  const session = ++generation;
  const win = getCurrentWindow();
  if (event.pointerType === 'mouse') {
    void positionWrites.then(() => {
      if (session !== generation) return;
      return nativeMouse ? win.startDragging() : invoke('drag_panel_freely');
    }).catch(error => onError(String(error)));
    return;
  }
  const releaseInput = retainDirectPointer();
  const target = event.currentTarget as HTMLElement;
  const pointer = event.pointerId, startX = event.screenX, startY = event.screenY;
  let origin: { x: number; y: number } | undefined, ratio = 1;
  let writing = false, ended = false, canceled = false, moved = false, frame = 0;
  let pending: { x: number; y: number } | undefined;
  let lastPosition: { x: number; y: number } | undefined;
  const finish = () => {
    if (ended && !writing && !pending && !frame) {
      releaseInput();
      if (cancelActiveDrag === abort) cancelActiveDrag = undefined;
    }
  };
  const schedule = () => {
    if (!frame && !writing && origin && !canceled && pending) frame = requestAnimationFrame(flush);
    finish();
  };
  const flush = () => {
    frame = 0;
    if (!origin || canceled || writing || !pending) { finish(); return; }
    const delta = pending; pending = undefined;
    const next = { x: origin.x + Math.round(delta.x * ratio), y: origin.y + Math.round(delta.y * ratio) };
    if (next.x === lastPosition?.x && next.y === lastPosition?.y) { finish(); return; }
    writing = true;
    positionWrites = positionWrites.catch(() => {}).then(async () => {
      if (session !== generation || canceled) return;
      await win.setPosition(new PhysicalPosition(next.x, next.y));
      lastPosition = next;
    }).catch(error => { pending = undefined; onError(String(error)); }).finally(() => {
      writing = false; schedule();
    });
  };
  const queue = (x: number, y: number) => {
    const delta = { x: x - startX, y: y - startY };
    moved ||= Math.hypot(delta.x, delta.y) > 6;
    // A tap must not jiggle the native window as the contact area shifts.
    if (moved) { pending = delta; schedule(); }
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointer || ended) return;
    e.preventDefault(); queue(e.screenX, e.screenY);
  };
  const detach = () => {
    ended = true;
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', cancel, true);
    window.removeEventListener('blur', abort);
    target.removeEventListener('lostpointercapture', lost);
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
  };
  const abort = () => {
    canceled = true; pending = undefined;
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    if (!ended) detach();
    finish();
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointer || ended) return;
    queue(e.screenX, e.screenY); detach(); schedule();
  };
  const cancel = (e: PointerEvent) => { if (e.pointerId === pointer) abort(); };
  const lost = (e: PointerEvent) => { if (e.pointerId === pointer && !ended) abort(); };
  cancelActiveDrag = abort;
  window.addEventListener('pointermove', move, { capture: true, passive: false });
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', cancel, true);
  window.addEventListener('blur', abort);
  target.addEventListener('lostpointercapture', lost);
  try { target.setPointerCapture(pointer); } catch { abort(); return; }
  // Wait for the previous gesture's last in-flight move before sampling origin.
  void positionWrites.then(() => Promise.all([win.outerPosition(), win.scaleFactor()])).then(([position, dpi]) => {
    if (canceled || session !== generation) return;
    origin = position; ratio = dpi; lastPosition = position; schedule();
  }).catch(error => { abort(); onError(String(error)); });
}
