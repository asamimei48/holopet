import { useEffect } from 'react';
import { theme, themeDerived, useTheme } from './theme';
import { loadAssetImage } from './assetImage';

const selector = '.pet-btn-sm, .pet-btn-xs, .pet-btn-action, .pet-pin-toggle';

// Canvas export needs a same-origin bitmap, see loadAssetImage.
const loadSkin = (file: string) => loadAssetImage(file);

// Rasterize the original nine-slice before animating the whole button.
// Integer boundaries avoid independently filtered CSS slices at fractional scales.
export function composePill(source: HTMLImageElement, width: number, height: number, ratio: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const ctx = canvas.getContext('2d')!;
  const bx = Math.min(Math.round(26.4 * ratio), Math.floor(canvas.width / 2));
  const by = Math.min(Math.round(26.4 * ratio), Math.floor(canvas.height / 2));
  const sx = [0, 88, source.width - 88, source.width];
  const sy = [0, 88, source.height - 88, source.height];
  const dx = [0, bx, canvas.width - bx, canvas.width];
  const dy = [0, by, canvas.height - by, canvas.height];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    const w = dx[x + 1] - dx[x], h = dy[y + 1] - dy[y];
    if (w && h) ctx.drawImage(source, sx[x], sy[y], sx[x + 1] - sx[x], sy[y + 1] - sy[y], dx[x], dy[y], w, h);
  }
  return canvas;
}

export function GameButtonSkins() {
  const { revision } = useTheme();
  useEffect(() => {
    let disposed = false;
    const keys = new Map<HTMLElement, string>();
    const textures = new Map<string, string>();
    const paint = async (button: HTMLElement) => {
      const filled = button.matches('.pet-btn-primary, .pet-btn-action.play, .pet-pin-toggle.active');
      const skin = filled ? 'button-filled' : theme.selection.button;
      // Layout size excludes the animated transform.
      const style = getComputedStyle(button);
      const width = parseFloat(style.width), height = parseFloat(style.height);
      if (!width || !height) return;
      const ratio = Math.max(2, window.devicePixelRatio || 1);
      const key = `${revision}:${skin}:${width}:${height}:${ratio}`;
      if (keys.get(button) === key) return;
      keys.set(button, key);
      const source = await loadSkin(themeDerived(skin + '.png'));
      if (disposed || !button.isConnected || keys.get(button) !== key) return;
      if (!textures.has(key)) {
        // A tainted canvas leaves the CSS nine-slice in place instead of failing.
        let data = '';
        try { data = composePill(source, width, height, ratio).toDataURL(); } catch { data = ''; }
        textures.set(key, data);
      }
      const texture = textures.get(key);
      if (!texture) return;
      button.style.setProperty('--pill-composed', `url("${texture}")`);
      button.dataset.composedPill = 'true';
    };
    const update = (button: HTMLElement) => { void paint(button).catch(console.error); };
    const resize = new ResizeObserver(entries => entries.forEach(entry => update(entry.target as HTMLElement)));
    const scan = () => {
      for (const button of keys.keys()) if (!button.isConnected) { resize.unobserve(button); keys.delete(button); }
      document.querySelectorAll<HTMLElement>(selector).forEach(button => {
        if (!keys.has(button)) resize.observe(button);
        update(button);
      });
    };
    const changes = new MutationObserver(scan);
    changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', scan);
    scan();
    return () => {
      for (const button of keys.keys()) { delete button.dataset.composedPill; button.style.removeProperty('--pill-composed'); }
      disposed = true; changes.disconnect(); resize.disconnect(); window.removeEventListener('resize', scan); };
  }, [revision]);
  return null;
}
