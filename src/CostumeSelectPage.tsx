import { convertFileSrc } from '@tauri-apps/api/core';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { ModelChoice } from './petControls';
import { themeAsset, themeDerived, useTheme, type ThemeConfig } from './theme';
import { trackDuration, trackValue, type MotionTrack } from './uiMotion';

type CostumeConfig = ThemeConfig['costumePage'];
type SlicedAsset = keyof CostumeConfig['slices'];

export function costumeSkinStyle(config: CostumeConfig, asset: SlicedAsset): CSSProperties {
  const source = asset === 'count' || asset === 'wearing'
    ? themeDerived(`costume-${asset}.png`) : themeAsset(config.assets[asset]);
  const slice = config.slices[asset];
  return { borderImageSource: `url("${source}")`, borderImageSlice: `${slice.slice.join(' ')} fill`,
    borderWidth: slice.width.map(value => `${value}px`).join(' ') };
}

function Corner({ corner, track, scale }: {
  corner: CostumeConfig['corners'][number]; track: MotionTrack; scale: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!ref.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const duration = trackDuration(track);
    const times = new Set([0, duration]);
    for (const clip of track.clips) { times.add(clip.start); times.add(clip.start + clip.duration); }
    for (let i = 1; i < duration * 240; i++) times.add(i / 240);
    const frames = [...times].sort((a, b) => a - b).map(time => {
      // Unity (x,-x) becomes CSS (x,x); the parent mirrors the other corners.
      const value = trackValue(track, time) * scale;
      return { offset: time / duration, transform: `translate(${value}px, ${value}px)` };
    });
    const animation = ref.current.animate(frames, { duration: duration * 1000, iterations: Infinity });
    return () => animation.cancel();
  }, [track, scale]);
  return <span ref={ref} className="pet-costume-corner" style={{
    left: corner.x, top: corner.y, width: corner.size, height: corner.size,
    backgroundColor: corner.color, maskImage: `url("${themeAsset(corner.asset)}")`,
  }} />;
}

function SelectionFrame({ config }: { config: CostumeConfig }) {
  return <span className="pet-costume-selection" aria-hidden="true" style={{
    width: `calc(100% + ${config.frameSize - config.cellWidth}px)`,
    height: `calc(100% + ${config.frameSize - config.cellHeight}px)`,
    left: (config.cellWidth - config.frameSize) / 2, top: (config.cellHeight - config.frameSize) / 2,
  }}>
    {['none', 'scaleX(-1)', 'scaleY(-1)', 'scale(-1)'].map(transform =>
      <span key={transform} className="pet-costume-corner-group" style={{ transform }}>
        {config.corners.map((corner, index) => <Corner key={index} corner={corner} scale={config.scale}
          track={corner.layer === 'base' ? config.tracks.base : config.tracks.outline} />)}
      </span>)}
  </span>;
}

function Skin({ config, asset, className, style }: {
  config: CostumeConfig; asset: SlicedAsset; className: string; style?: CSSProperties;
}) {
  return <span className={`pet-costume-skin ${className}`} style={{ ...costumeSkinStyle(config, asset), ...style }} aria-hidden="true" />;
}

function Thumbnail({ config, model, revision }: { config: CostumeConfig; model: ModelChoice; revision: number }) {
  return <>
    <Skin config={config} asset="back" className="pet-costume-card-back" />
    <Skin config={config} asset="shadow" className="pet-costume-thumbnail-shadow" style={{ inset: -config.shadowInset }} />
    <Skin config={config} asset="base" className="pet-costume-thumbnail-base" />
    {model.preview_path && <img className="pet-costume-preview"
      style={{ maskImage: `url("${themeDerived('costume-thumbnail-mask.png')}")` }}
      src={`${convertFileSrc(model.preview_path)}?v=${revision}`} alt="" draggable={false} />}
    <Skin config={config} asset="outline" className="pet-costume-thumbnail-outline" />
  </>;
}

export function CostumeSelectPage({ models, currentDirectory, busy, onSelect }: {
  models: ModelChoice[]; currentDirectory: string; busy: boolean; onSelect: (directory: string) => void;
}) {
  const appearance = useTheme();
  const config = appearance.config.costumePage;
  const current = models.find(model => model.directory === currentDirectory);
  const names: Record<string, string> = config.costumeNames;
  const header = config.header;
  const frameExtra = config.frameSize - config.cellWidth;
  const gridWidth = config.columns * config.cellWidth + (config.columns - 1) * config.gapX + frameExtra;
  return <section className="pet-costume-page" aria-label="衣装選択">
    <div className="pet-costume-summary-align" style={{ maxWidth: gridWidth, paddingInline: frameExtra / 2 }}>
    {current && <div className="pet-costume-current" aria-label="現在選択中の衣装" style={{
      maxWidth: header.width, height: header.height, marginTop: header.topGap,
    }}>
      <div className="pet-costume-current-thumbnail" style={{ width: header.thumbnailSize, height: header.thumbnailSize }}>
        <Thumbnail config={config} model={current} revision={appearance.revision} />
      </div>
      <div className="pet-costume-current-text" style={{ left: header.textLeft, paddingTop: header.textTop }}>
        <p style={{ fontSize: header.fontSize, color: header.color,
          WebkitTextStroke: `${header.outlineWidth * 2}px #fff` }}>{names[current.label] || current.label}</p>
      </div>
    </div>}
    <div className="pet-costume-separator" aria-hidden="true" style={{
      maxWidth: header.width, height: header.separatorHeight, marginTop: header.separatorGap,
    }}>
      {header.separator.map((item, index) => <span key={index} style={{
        left: `calc(50% + ${item.x / header.width * 100}%)`, top: '50%',
        width: `${item.width / header.width * 100}%`, height: item.height,
        backgroundColor: item.color, maskImage: `url("${themeAsset(item.asset)}")`,
      }} />)}
    </div>
    </div>
    <div className="pet-costume-grid" style={{
      gridTemplateColumns: `repeat(${config.columns}, minmax(0, ${config.cellWidth}px))`,
      maxWidth: gridWidth,
      paddingInline: frameExtra / 2,
      columnGap: config.gapX, rowGap: config.gapY, paddingTop: config.paddingTop, paddingBottom: config.paddingBottom,
    }}>
      {models.map(model => {
        const selected = currentDirectory === model.directory;
        return <button key={model.directory} className="pet-costume-card" type="button"
          style={{ aspectRatio: `${config.cellWidth} / ${config.cellHeight}` }}
          aria-label={`衣装 ${names[model.label] || model.label}`} aria-pressed={selected}
          disabled={busy} onClick={() => onSelect(model.directory)}>
          <Thumbnail config={config} model={model} revision={appearance.revision} />
          {selected && <span className="pet-costume-wearing" aria-hidden="true" style={{
            right: -config.wearingOffset, top: -config.wearingOffset, width: config.wearingSize, height: config.wearingSize,
          }}>
            <Skin config={config} asset="wearing" className="pet-costume-wearing-base" />
            <img src={themeAsset(config.assets.wearingIcon)} alt="" draggable={false}
              style={{ width: config.wearingIconSize, height: config.wearingIconSize }} />
            <Skin config={config} asset="wearingOutline" className="pet-costume-wearing-outline" />
          </span>}
          {selected && <SelectionFrame config={config} />}
        </button>;
      })}
    </div>
  </section>;
}
