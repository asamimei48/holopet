import React, { useLayoutEffect, useRef, useState } from 'react';
import { theme, themeColors, themeAsset, useTheme } from './theme';
import { trackDuration, trackFrames } from './uiMotion';

// Original Unity sprites: PPU 200, Canvas reference PPU 100. The pet uses
// 65% of the game's logical UI dimensions. See tools/button/dialogue-prefab.json.
const UI_SCALE = .65;
const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadSprite(name: string) {
  const file = themeAsset(`${name}.png`);
  if (!imageCache.has(file)) imageCache.set(file, new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = file;
  }));
  return imageCache.get(file)!;
}

// These sprites have borders meeting exactly at the centre. Sampling one texel
// there reproduces Unity's stretched centre UV without a zero-width canvas crop.
function drawSliced(ctx: CanvasRenderingContext2D, source: HTMLImageElement | HTMLCanvasElement,
  width: number, height: number) {
  const sw = source.width, sh = source.height;
  const scale = Math.min(UI_SCALE / 2, width / sw, height / sh);
  const bx = sw / 2 * scale, by = sh / 2 * scale;
  const dpr = ctx.getTransform().a;
  const snap = (value: number) => Math.round(value * dpr) / dpr;
  const dx = [0, bx, width - bx, width].map(snap);
  const dy = [0, by, height - by, height].map(snap);
  const sx = [0, sw / 2, sw / 2, sw], sy = [0, sh / 2, sh / 2, sh];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    const dw = dx[x + 1] - dx[x], dh = dy[y + 1] - dy[y];
    if (dw <= 0 || dh <= 0) continue;
    ctx.drawImage(source, x === 1 ? sx[x] - .5 : sx[x], y === 1 ? sy[y] - .5 : sy[y],
      Math.max(1, sx[x + 1] - sx[x]), Math.max(1, sy[y + 1] - sy[y]),
      dx[x], dy[y], dw, dh);
  }
}

function SpriteBackground({ base, outline, color, alpha = 1 }: {
  base: string; outline?: string; color?: string; alpha?: number;
}) {
  const { revision } = useTheme();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    let disposed = false;
    const paint = async () => {
      const [image, border] = await Promise.all([loadSprite(base), outline ? loadSprite(outline) : undefined]);
      if (disposed) return;
      // Layout size excludes the animated ancestor's scale. Sampling the
      // transformed rectangle here would distort the sliced artwork mid-pop.
      const width = canvas.clientWidth, height = canvas.clientHeight;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext('2d')!;
      ctx.scale(ratio, ratio);
      let source: HTMLImageElement | HTMLCanvasElement = image;
      if (color) {
        const tint = document.createElement('canvas');
        tint.width = image.width; tint.height = image.height;
        const t = tint.getContext('2d')!;
        t.drawImage(image, 0, 0); t.globalCompositeOperation = 'source-in';
        t.fillStyle = color; t.fillRect(0, 0, tint.width, tint.height);
        source = tint;
      }
      ctx.globalAlpha = alpha;
      drawSliced(ctx, source, width, height);
      ctx.globalAlpha = 1;
      if (border) drawSliced(ctx, border, width, height);
    };
    const redraw = () => { void paint().catch(console.error); };
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas); redraw();
    return () => { disposed = true; observer.disconnect(); };
  }, [base, outline, color, alpha, revision]);
  return <canvas ref={ref} className="pet-dialogue-sprite" aria-hidden="true" />;
}

export function GameDialogue({ name, text, revision, onPointerDown }: {
  name: string; text: string; revision: number; onPointerDown: React.PointerEventHandler<HTMLElement>;
}) {
  const { revision: themeRevision } = useTheme();
  const sectionRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ rows: 1, width: 0, revision: -1 });
  const { rows } = layout;
  const ready = layout.revision === revision;
  useLayoutEffect(() => {
    const element = measureRef.current!;
    const parent = sectionRef.current!.parentElement!;
    let disposed = false, fontsReady = false;
    const measure = () => {
      if (disposed || !fontsReady) return;
      const available = Math.max(1, parent.clientWidth - 36);
      const padding = 83.2;
      element.style.width = 'max-content';
      element.style.whiteSpace = 'pre';
      const naturalWidth = element.getBoundingClientRect().width;
      const singleLine = !/[\r\n]/.test(text) && naturalWidth + padding <= available;
      const width = singleLine ? Math.min(available, Math.max(128,
        (nameRef.current?.offsetWidth ?? 0) + 20.8, Math.ceil(naturalWidth + padding + 1))) : available;
      element.style.width = `${Math.max(1, width - padding)}px`;
      element.style.whiteSpace = 'pre-wrap';
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
      const rows = singleLine ? 1 : Math.max(2, Math.min(3, Math.round(element.scrollHeight / lineHeight)));
      setLayout(previous => previous.rows === rows && previous.width === width && previous.revision === revision
        ? previous : { rows, width, revision });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    void document.fonts.ready.then(() => { fontsReady = true; measure(); });
    return () => { disposed = true; observer.disconnect(); };
  }, [text, name, revision, themeRevision]);
  useLayoutEffect(() => {
    if (!ready) return;
    const section = sectionRef.current!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const animations: Animation[] = [];
    const cancel = () => animations.forEach(animation => animation.cancel());
    if (!reduced.matches) {
      for (const [track, property] of [[theme.motion.dialogueScale, 'transform'],
        [theme.motion.dialogueAlpha, 'opacity']] as const) {
        animations.push(section.animate(trackFrames(track, property), {
          duration: trackDuration(track) * 1000,
        }));
      }
      const charMotion = theme.motion.text;
      textRef.current!.querySelectorAll('.pet-dialogue-char').forEach((character, index) => {
        animations.push(character.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: charMotion.duration * 1000,
          delay: (charMotion.start + index * charMotion.stagger) * 1000,
          easing: 'linear', fill: 'backwards',
        }));
      });
    }
    reduced.addEventListener('change', cancel);
    return () => { cancel(); reduced.removeEventListener('change', cancel); };
  }, [ready, revision, themeRevision]);
  const base = rows === 2 ? 'ui_999_serif_2row_base_9s' : `ui_999_serif_${rows}row_base_wh_9s`;
  return <>
    <div ref={measureRef} className="pet-dialogue-text pet-dialogue-measure" aria-hidden="true" lang="ja">{text}</div>
    <section ref={sectionRef} className="pet-dialogue" data-rows={rows} aria-label="角色台词"
    style={{ width: layout.width || undefined, visibility: ready ? 'visible' : 'hidden' }}
    aria-live="polite" onPointerDown={onPointerDown}>
    <SpriteBackground base={base} outline={`ui_999_serif_${rows}row_outline_9s`} color={themeColors.accent} alpha={.95} />
    <div ref={nameRef} className="pet-dialogue-name">
      <SpriteBackground base="ui_999_serif_name_base_wh_9s" />
      {name === theme.name && <span className="pet-dialogue-motif" aria-hidden="true" />}
      <span>{name === theme.name ? theme.dialogueName : name}</span>
    </div>
    <div ref={textRef} className="pet-dialogue-text" lang="ja">{Array.from(text).map((character, index) =>
      <span className="pet-dialogue-char" key={index}>{character}</span>)}</div>  </section></>;
}
