import { useEffect } from 'react';
import { themeAsset, useTheme } from './theme';
import { loadAssetImage } from './assetImage';

// Nine-slice geometry of the binder tab sprites, at desktop scale.
type Slice = { top: number; right: number; bottom: number; left: number };
type Layer = {
  selector: string; sprite: string; slice: Slice; border: Slice;
  mode: 'mask' | 'paint'; property: string; attribute: string;
};

const LAYERS: Layer[] = [
  {
    selector: '.pet-voice-tab-base', sprite: 'ui_999_binder_tab_button_base_horizontal.png',
    slice: { top: 39, right: 40, bottom: 1, left: 38 }, border: { top: 23.4, right: 24, bottom: 0.6, left: 22.8 },
    mode: 'mask', property: '--tab-mask', attribute: 'composedMask',
  },
  {
    selector: '.pet-voice-tab-motif-mask', sprite: 'ui_999_binder_tab_button_base_horizontal.png',
    slice: { top: 39, right: 40, bottom: 1, left: 38 }, border: { top: 23.4, right: 24, bottom: 0.6, left: 22.8 },
    mode: 'mask', property: '--tab-mask', attribute: 'composedMask',
  },
  {
    selector: '.pet-voice-tab-gradation', sprite: 'ui_999_binder_tab_button_gradation_horizontal.png',
    slice: { top: 44, right: 40, bottom: 1, left: 41 }, border: { top: 26.4, right: 24, bottom: 0.6, left: 24.6 },
    mode: 'paint', property: '--tab-skin', attribute: 'composedPaint',
  },
  {
    selector: '.pet-voice-tab-frame', sprite: 'ui_999_binder_tab_button_frame_horizontal.png',
    slice: { top: 38, right: 39, bottom: 1, left: 39 }, border: { top: 22.8, right: 23.4, bottom: 0.6, left: 23.4 },
    mode: 'paint', property: '--tab-skin', attribute: 'composedPaint',
  },
];

const loadSprite = (url: string) => loadAssetImage(url);

// Rasterize a nine-slice once at the element's pixel size. Slice edges are rounded
// to whole device pixels and butt exactly: a CSS nine-slice lands on fractional
// pixels and leaks the layer underneath at the joints, while overlapping the
// slices here would composite translucent joint pixels twice and show a brighter
// seam instead.
function composeNineSlice(source: HTMLImageElement, width: number, height: number,
  ratio: number, slice: Slice, border: Slice) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const context = canvas.getContext('2d');
  if (!context) return '';
  const sx = [0, slice.left, Math.max(slice.left, source.width - slice.right), source.width];
  const sy = [0, slice.top, Math.max(slice.top, source.height - slice.bottom), source.height];
  const dx = [0, border.left, width - border.right, width].map(value => Math.round(value * ratio));
  const dy = [0, border.top, height - border.bottom, height].map(value => Math.round(value * ratio));
  for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) {
    const sw = sx[column + 1] - sx[column], sh = sy[row + 1] - sy[row];
    const dw = dx[column + 1] - dx[column], dh = dy[row + 1] - dy[row];
    if (dw > 0 && dh > 0 && sw > 0 && sh > 0)
      context.drawImage(source, sx[column], sy[row], sw, sh, dx[column], dy[row], dw, dh);
  }
  // A tainted canvas cannot be exported; return empty so the CSS nine-slice stays.
  try { return canvas.toDataURL(); } catch { return ''; }
}

export function TabSkin() {
  const { revision } = useTheme();
  useEffect(() => {
    let disposed = false;
    const sprites = new Map<string, Promise<HTMLImageElement>>();
    const skins = new Map<string, string>();
    const watched = new Map<HTMLElement, { observer: ResizeObserver; layer: Layer }>();
    const generations = new Map<HTMLElement, number>();

    const paint = async (element: HTMLElement, layer: Layer) => {
      // offsetWidth/Height exclude the press/release transform on purpose.
      const width = element.offsetWidth, height = element.offsetHeight;
      if (!width || !height) return;
      const ratio = Math.max(2, window.devicePixelRatio || 1);
      const key = `${revision}:${layer.selector}:${width}x${height}:${ratio}`;
      const generation = (generations.get(element) ?? 0) + 1;
      generations.set(element, generation);
      if (!skins.has(key)) {
        if (!sprites.has(layer.sprite)) sprites.set(layer.sprite, loadSprite(themeAsset(layer.sprite)));
        const image = await sprites.get(layer.sprite)!.catch(() => null);
        if (disposed || !image) return;
        skins.set(key, composeNineSlice(image, width, height, ratio, layer.slice, layer.border));
      }
      const skin = skins.get(key);
      // A tab can be resized again while a sprite is still loading; drop stale work.
      if (!skin || !element.isConnected || generations.get(element) !== generation) return;
      element.style.setProperty(layer.property, `url("${skin}")`);
      element.dataset[layer.attribute] = 'true';
    };
    const refresh = (element: HTMLElement, layer: Layer) => { void paint(element, layer); };
    const refreshAll = () => { for (const [element, entry] of watched) void paint(element, entry.layer); };
    const scan = () => {
      for (const [element, entry] of watched) {
        if (element.isConnected) continue;
        entry.observer.disconnect(); watched.delete(element); generations.delete(element);
      }
      for (const layer of LAYERS) {
        for (const element of document.querySelectorAll<HTMLElement>(layer.selector)) {
          if (watched.has(element)) continue;
          const observer = new ResizeObserver(() => refresh(element, layer));
          watched.set(element, { observer, layer });
          observer.observe(element, { box: 'border-box' });
          refresh(element, layer);
        }
      }
    };
    const changes = new MutationObserver(scan);
    changes.observe(document.body, { childList: true, subtree: true });
    // Every selection changes the surface height (43.2 -> 49.8). Repaint on each
    // observed step and once more when the transition settles, so a tab that was
    // picked after the first one still gets its own bake.
    const settled = (event: Event) => {
      if (event instanceof TransitionEvent && event.propertyName === 'height') refreshAll();
    };
    document.addEventListener('transitionend', settled, true);
    // Selection is committed on pointerdown; repaint once the 100ms height
    // transition has certainly finished so a newly picked tab is never left with
    // the previous size's bake.
    const pressed = () => { window.setTimeout(refreshAll, 260); };
    document.addEventListener('pointerdown', pressed, true);
    window.addEventListener('resize', scan);
    scan();
    return () => {
      disposed = true;
      changes.disconnect();
      document.removeEventListener('transitionend', settled, true);
      document.removeEventListener('pointerdown', pressed, true);
      window.removeEventListener('resize', scan);
      for (const [element, entry] of watched) {
        entry.observer.disconnect();
        delete element.dataset[entry.layer.attribute];
        element.style.removeProperty(entry.layer.property);
      }
      watched.clear(); generations.clear();
    };
  }, [revision]);
  return null;
}
