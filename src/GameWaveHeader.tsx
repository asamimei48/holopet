import { useEffect, useRef, type CSSProperties } from 'react';
import { theme, themeAsset, themeColors, useTheme } from './theme';
import { interpolateWavePoints, type WavePoint } from './headerWave';

const SCALE = .6;
function roundedPath(points: WavePoint[]) {
  const contour = new Path2D();
  contour.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], prev = points[i - 1], next = points[i + 1];
    const before = Math.hypot(prev.x - p.x, prev.y - p.y);
    const after = Math.hypot(next.x - p.x, next.y - p.y);
    const dot = ((prev.x - p.x) * (next.x - p.x) + (prev.y - p.y) * (next.y - p.y)) / (before * after);
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    const radius = Math.min(p.radius, Math.min(before, after) * .5 * Math.tan(angle / 2));
    if (radius > 0 && Number.isFinite(radius)) contour.arcTo(p.x, p.y, next.x, next.y, radius);
    else contour.lineTo(p.x, p.y);
  }
  const last = points[points.length - 1];
  contour.lineTo(last.x, last.y);

  const fill = new Path2D();
  fill.addPath(contour);
  fill.lineTo(last.x, 4000);
  fill.lineTo(points[0].x, 4000);
  fill.closePath();
  return { contour, fill };
}

export function GameWaveHeader({ characterPage = false }: { characterPage?: boolean }) {
  const { revision } = useTheme();
  const header = { ...theme.header, ...(characterPage ? {
    name: theme.characterPage.title, grouping: theme.characterPage.subtitle,
  } : {}), color: themeColors.accent };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef(performance.now());
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let width = 0, height = 0;
    const draw = (now: number) => {
      const seconds = reducedMotion.matches ? 0 : (now - clockRef.current) / 1000;
      const ratio = window.devicePixelRatio || 1;
      const pixelsWide = Math.round(width * ratio), pixelsHigh = Math.round(height * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      if (!pixelsWide || !pixelsHigh) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pixelsWide, pixelsHigh);
      const points = interpolateWavePoints(header.vertices, seconds, header.duration);
      // Move the viewport, not the source vertices: retain the original right
      // handles for curvature, but keep their end cap outside the panel.
      ctx.setTransform(ratio * SCALE, 0, 0, -ratio * SCALE,
        ratio * theme.headerViewport.offsetX,
        ratio * (SCALE * header.height + theme.headerViewport.offsetY));
      ctx.rotate(header.rotationDegrees * Math.PI / 180);
      const { contour, fill } = roundedPath(points);
      ctx.fillStyle = header.color;
      ctx.strokeStyle = header.color;
      ctx.lineWidth = header.thickness;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.fill(fill);
      ctx.stroke(contour);
    };
    const tick = (now: number) => {
      draw(now);
      if (!reducedMotion.matches) frame = requestAnimationFrame(tick);
    };
    const restart = () => { cancelAnimationFrame(frame); tick(performance.now()); };
    const observer = new ResizeObserver(([entry]) => {
      // Opening rotates the ancestors. Screen bounds include that transform
      // and must never become the persistent canvas drawing dimensions.
      const rect = entry.contentRect;
      width = rect.width;
      height = rect.height;
      draw(performance.now());
    });
    observer.observe(canvas);
    reducedMotion.addEventListener('change', restart);
    restart();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); reducedMotion.removeEventListener('change', restart); };
  }, [revision]);

  const page = theme.characterPage;
  const pageStyle = characterPage ? {
    '--page-title-size': `${page.titleFontSize}px`, '--page-title-spacing': `${page.titleLetterSpacingEm}em`,
    '--page-title-top': `${page.titleTop}px`, '--page-title-line-height': `${page.titleLineHeight}px`,
    '--page-subtitle-size': `${page.subtitleFontSize}px`, '--page-subtitle-top': `${page.subtitleTop}px`,
    '--page-subtitle-line-height': `${page.subtitleLineHeight}px`,
    '--page-icon-size': `${page.headerIconSize}px`, '--page-icon-top': `${page.headerIconTop}px`,
    '--page-shadow-size': `${page.headerShadowSize}px`, '--page-shadow-top': `${page.headerShadowTop}px`,
  } as CSSProperties : undefined;
  return <header className={`mio-wave-header${characterPage ? ' mio-character-header' : ''}`} style={pageStyle}>
    <canvas ref={canvasRef} className="mio-game-wave" style={{ opacity: header.opacity }} aria-hidden="true" />
    {characterPage && <img className="mio-header-motif mio-page-icon-shadow" src={themeAsset(page.headerShadow)} alt="" aria-hidden="true" />}
    <img className="mio-header-motif" src={themeAsset(characterPage ? page.headerIcon : theme.motif)} alt="" aria-hidden="true" />
    <div className="mio-header-lettering">
      <p className="mio-wave-grouping">{header.grouping}</p>
      <h1 className="mio-wave-name">{header.name}</h1>
    </div>
  </header>;
}
