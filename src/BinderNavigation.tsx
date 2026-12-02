import type { CSSProperties } from 'react';
import { theme, themeAsset, themeDerived, useTheme } from './theme';

export type BinderPage = 'home' | 'data' | 'characters' | 'settings' | 'costumes' | 'voices';

// Original ParkMenuSmartphone/Footer. No notification badges or placeholder art.
export function BinderNavigation({ page, onChange }: { page: BinderPage; onChange: (page: BinderPage) => void }) {
  useTheme();
  const nav = theme.navigation;
  const style = {
    '--nav-width': `${nav.width}px`, '--nav-height': `${nav.height}px`,
    '--nav-icon-size': `${nav.iconSize}px`, '--nav-shadow-size': `${nav.shadowSize}px`,
    '--nav-font-size': `${nav.fontSize}px`, '--nav-line-height': `${nav.lineHeight}px`,
    '--nav-label-opacity': nav.labelOpacity, '--nav-slot-width': `${nav.slotWidth}px`,
    '--nav-icon-top': `${nav.iconTop}px`, '--nav-label-top': `${nav.labelTop}px`,
  } as CSSProperties;
  const entry = (target: 'characters' | 'settings', index: number, icon: string, shadow: string, label: string, aria: string) =>
    <button type="button" className="pet-binder-nav-button" aria-label={aria} aria-current={page === target ? 'page' : undefined}
      style={{ left: `${nav.slotLeft[index]}px` }} onClick={() => onChange(target)}>
      <span className="pet-binder-nav-icon" aria-hidden="true">
        <img className="pet-binder-nav-icon-shadow" src={themeAsset(shadow)} alt="" draggable={false} />
        <img src={themeAsset(icon)} alt="" draggable={false} />
      </span>
      <span className="pet-binder-nav-label">{label}</span>
    </button>;
  return <nav className="pet-binder-navigation" aria-label="活页夹页面" style={style}>
    <img className="pet-binder-nav-background" src={themeDerived(nav.background)} alt="" aria-hidden="true" draggable={false} />
    {entry('characters', 0, nav.characterIcon, nav.characterShadow, nav.characterLabel, '切换角色页面')}
    <button type="button" className="pet-binder-nav-button" aria-label="DATA" aria-current={page === 'data' ? 'page' : undefined}
      style={{ left: `${nav.slotLeft[1]}px` }} onClick={() => onChange('data')}>
      <span className="pet-binder-nav-icon" aria-hidden="true">
        <img className="pet-binder-nav-icon-shadow" src={themeAsset(nav.dataShadow)} alt="" draggable={false} />
        <img src={themeAsset(nav.dataIcon)} alt="" draggable={false} />
      </span>
      <span className="pet-binder-nav-label">{nav.dataLabel}</span>
    </button>
    {entry('settings', 2, nav.settingsIcon, nav.settingsShadow, nav.settingsLabel, '设置页面')}
  </nav>;
}
