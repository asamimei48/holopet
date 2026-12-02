import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import type { ModelChoice } from './petControls';
import { theme, themeAsset, useTheme } from './theme';

export function characterChoices(models: ModelChoice[]) {
  return [...new Map(models.filter(model => /^\d{5}$/.test(model.character_id))
    .map(model => [model.character_id, model])).values()]
    .sort((a, b) => Number(a.character_id) - Number(b.character_id));
}

export function CharacterSelectPage({ models, selected, busy, onSelect }: {
  models: ModelChoice[]; selected?: string; busy: boolean; onSelect: (id: string) => void;
}) {
  const appearance = useTheme();
  const page = theme.characterPage;
  const root = useRef<HTMLElement>(null);
  const ids = characterChoices(models).map(model => model.character_id).join(',');
  useLayoutEffect(() => {
    const element = root.current!;
    const binder = element.closest<HTMLElement>('.pet-binder-window');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const cells = Array.from(element.querySelectorAll<HTMLElement>('.pet-character-cell'));
    const animations: Animation[] = [];
    let observer: IntersectionObserver | undefined, serial = 0, shown = false;
    const reveal = (cell: HTMLElement) => {
      if (cell.dataset.revealed === 'true') return;
      cell.dataset.revealed = 'true';
      if (reduced.matches) return;
      const data = page.reveal;
      const frames = Array.from({ length: 49 }, (_, i) => {
        const t = i / 48, x = t - 1;
        const scale = 1 + (data.overshoot + 1) * x ** 3 + data.overshoot * x ** 2;
        return { offset: t, transform: `scale(${scale})`, opacity: Math.min(1, t * 4) };
      });
      animations.push(cell.animate(frames, { duration: data.duration * 1000,
        delay: serial++ * data.stagger * 1000, fill: 'both' }));
    };
    const activate = () => {
      if (shown || binder?.dataset.binderVisible !== 'true') return;
      shown = true;
      observer = new IntersectionObserver(entries => {
        serial = 0;
        for (const entry of entries) if (entry.isIntersecting) {
          reveal(entry.target as HTMLElement); observer?.unobserve(entry.target);
        }
      }, { root: element.closest('.pet-controls-window'), threshold: .1 });
      cells.forEach(cell => observer!.observe(cell));
    };
    cells.forEach(cell => { cell.dataset.revealed = 'false'; });
    const visibility = new MutationObserver(activate);
    if (binder) visibility.observe(binder, { attributes: true, attributeFilter: ['data-binder-visible'] });
    activate();
    return () => { observer?.disconnect(); visibility.disconnect(); animations.forEach(animation => animation.cancel()); };
  }, [appearance.revision, ids]);
  const style = {
    '--character-columns': page.columns,
    '--character-cell-width': `${page.cellWidth}px`, '--character-cell-height': `${page.cellHeight}px`,
    '--character-icon-size': `${page.iconSize}px`, '--character-font-size': `${page.fontSize}px`,
    '--character-name-top': `${page.nameTop}px`, '--character-name-height': `${page.nameHeight}px`,
    '--character-gap-x': `${page.gapX}px`, '--character-gap-y': `${page.gapY}px`,
    '--character-padding-top': `${page.paddingTop}px`, '--character-padding-bottom': `${page.paddingBottom}px`,
    '--character-border-width': `${page.borderWidth}px`, '--character-border-opacity': page.borderOpacity,
    '--character-shadow': `url("${themeAsset(page.shadow)}")`, '--character-shadow-slice': page.shadowSlice,
    '--character-shadow-border': `${page.shadowBorderWidth}px`,
    '--character-shadow-width': `${page.shadowWidth}px`, '--character-shadow-height': `${page.shadowHeight}px`,
    '--character-shadow-left': `${page.shadowLeft}px`, '--character-shadow-top': `${page.shadowTop}px`,
  } as CSSProperties;
  return <section ref={root} className="pet-character-grid" aria-label="切换角色" style={style}>
    {characterChoices(models).map(model => {
      const pack = appearance.available.find(item => item.id === model.character_id);
      const name = pack?.short_name || model.character_name;
      return <div className="pet-character-cell" key={model.character_id}>
        <button className="pet-character-portrait" type="button" aria-label={`切换为${name}`}
          aria-pressed={selected === model.character_id} disabled={busy} onClick={() => onSelect(model.character_id)}>
          <span className="pet-character-shadow" aria-hidden="true" />
          {pack?.icon_path && <img className="pet-character-icon" src={`${convertFileSrc(pack.icon_path)}?v=${appearance.revision}`}
            alt="" draggable={false} />}
          <span className="pet-character-border" aria-hidden="true" />
        </button>
        <span className="pet-character-name">{name}</span>
      </div>;
    })}
  </section>;
}
