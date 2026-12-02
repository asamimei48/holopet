import { useEffect } from 'react';

const directPointers = new Set<number>();
const drags = new Set<symbol>();
export const hasDirectPointer = () => directPointers.size > 0 || drags.size > 0;
// Keep hit-test polling paused until the final native move has completed.
export function retainDirectPointer() {
  const token = Symbol();
  drags.add(token);
  return () => { drags.delete(token); };
}

// Hit-test polling must not toggle native click-through while any pointer
// gesture is active. This also closes the race between pointerdown and the
// native VK_LBUTTON state becoming visible to the polling command.
export function PointerInput() {
  useEffect(() => {
    const down = (event: PointerEvent) => {
      const target = event.target;
      if (event.pointerType === 'mouse' && target instanceof Element &&
        !target.closest('button, select, input, .pet-select-shell, [role="button"], [role="tab"]')) return;
      directPointers.add(event.pointerId);
    };
    const up = (event: PointerEvent) => { directPointers.delete(event.pointerId); };
    const clear = () => directPointers.clear();
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', clear);
    return () => {
      clear();document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('blur', clear);
    };
  }, []);
  return null;
}
