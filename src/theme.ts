import { useSyncExternalStore } from 'react';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import fallback from '../theme/00000/theme.json';
import fallbackCharms from '../theme/00000/derived/binder-charms.json';

export type ThemeConfig = typeof fallback;
export interface CharmRect { x: number; y: number; width: number; height: number; pivot: [number, number] }
export type ThemeCharms = Partial<Record<'band' | 'chain' | 'motif', CharmRect>>;
export interface ThemeChoice { id: string; name: string; short_name?: string; icon_path?: string }
export interface ThemeSnapshot {
  id: string; revision: number; config: ThemeConfig; charms: ThemeCharms;
  asset_root: string; derived_root: string; available: ThemeChoice[];
}
export let theme: ThemeConfig = fallback;
export let themeColors: Record<string, string> = {};
let snapshot: ThemeSnapshot = { id: fallback.id, revision: 0, config: fallback,
  charms: fallbackCharms, asset_root: '', derived_root: '', available: [{ id: fallback.id, name: fallback.name }] };
let error = '';
let view = { ...snapshot, error };
const subscribers = new Set<() => void>();
const beforeChanges = new Set<() => void>();
export const onThemeWillChange = (prepare: () => void) => {
  beforeChanges.add(prepare);
  return () => { beforeChanges.delete(prepare); };
};
const publish = () => { view = { ...snapshot, error }; subscribers.forEach(notify => notify()); };
export const useTheme = () => useSyncExternalStore(
  callback => { subscribers.add(callback); return () => { subscribers.delete(callback); }; }, () => view);
export const getTheme = () => snapshot;
const resource = (root: string, fallbackBase: string, name: string) => root
  ? `${convertFileSrc(`${root.replace(/\\/g, '/')}/${name}`)}?v=${snapshot.revision}`
  : `${fallbackBase}${name}`;
export const themeAsset = (name: string) => resource(snapshot.asset_root, theme.assetBase, name);
export const themeDerived = (name: string) => resource(snapshot.derived_root, theme.derivedBase, name);
const skin = (name: string) => `url("${themeDerived(name + '.png')}")`;
const icon = (name: string) => `url("${themeAsset(name + '.png')}")`;

// A full-width pill animates to the motion peak, so it paints half of the extra
// scale past each edge. The binder scrollport and the content mask leave that
// much room; otherwise the overshoot is sliced flat by their clip edges.
function binderScrollBleed(config: ThemeConfig) {
  const peak = Math.max(config.motion.release.initial, ...config.motion.release.clips.map(clip => clip.end));
  const row = config.binder.page.width - config.binder.content.left - config.binder.content.right
    - config.binder.content.scrollbarGap - config.binder.scrollbar.thumbWidth;
  return Math.ceil(Math.max(0, peak - 1) / 2 * row) + 3;
}

function applyStyles() {
  themeColors = Object.fromEntries(Object.entries(theme.colorSlots).map(([role, slot]) =>
    [role, theme.palette[slot as keyof typeof theme.palette]]));
  const colors = themeColors;
  const vars: Record<string, string> = {
    '--accent': colors.accent,
    '--game-body-color': theme.bodyTypography.color,
    '--game-body-alpha': String(theme.bodyTypography.alpha),
    '--game-body-title-alpha': String(theme.bodyTypography.titleAlpha),
    '--game-body-note-alpha': String(theme.bodyTypography.noteAlpha),
    '--game-body-outline': theme.bodyTypography.outlineColor,
    // CSS stroke straddles the contour; paint fill last to keep only its outer half.
    '--game-body-stroke-width': `${2 * theme.bodyTypography.outlinePixels * theme.bodyTypography.scale}px`,
    '--binder-top-space': `${theme.binder.animationSpace.top}px`,
    '--binder-width': `${theme.binder.width}px`,
    '--binder-background-tile': `url("${themeDerived('binder-background-tile.png')}")`,
    '--binder-swing-space': `${theme.binder.swingSpace}px`,
    '--binder-height': `${theme.binder.height}px`,
    '--binder-page-x': `${theme.binder.page.x}px`,
    '--binder-page-y': `${theme.binder.page.y}px`,
    '--binder-page-width': `${theme.binder.page.width}px`,
    '--binder-page-height': `${theme.binder.page.height}px`,
    '--binder-content-left': `${theme.binder.content.left}px`,
    '--binder-content-right': `${theme.binder.content.right}px`,
    '--binder-scrollbar-gap': `${theme.binder.content.scrollbarGap}px`,
    '--binder-scroll-bleed': `${binderScrollBleed(theme)}px`,
    '--binder-inner-radius': `${theme.binder.innerPanel.radius}px`,
    '--binder-inner-inset-y': `${theme.binder.innerPanel.insetY}px`,
    '--binder-inner-inset': `${theme.binder.innerPanel.inset}px`,
    '--binder-header-top': `${theme.binder.header.top}px`,
    '--binder-header-height': `${theme.binder.header.height}px`,
    '--binder-scroll-fade': `${theme.binder.content.fade}px`,
    '--binder-scroll-track-width': `${theme.binder.scrollbar.trackWidth}px`,
    '--binder-scroll-width': `${theme.binder.scrollbar.thumbWidth}px`,
    '--binder-scroll-track': `url("${themeAsset('ui_999_base_r4_9s.png')}")`,
    '--binder-scroll-radius': `${theme.binder.scrollbar.thumbRadius}px`,
    '--binder-back-arrow': `url("${themeAsset('ui_999_ico_arrow.png')}")`,
    '--binder-scroll-color': theme.palette[theme.binder.scrollbar.thumbColorSlot as keyof typeof theme.palette],
    '--binder-scroll-track-color': theme.binder.scrollbar.trackColor,
    '--binder-nav-height': `${theme.navigation.height}px`,
    '--binder-nav-bottom-gap': `${theme.navigation.bottomGap}px`,
    '--binder-nav-content-gap': `${theme.navigation.contentGap}px`,
    '--pill-height': `${theme.controlHeight}px`,
    '--game-action-min-width': `${theme.actionMinWidth}px`,
    '--game-control-font-size': `${theme.controlTypography.fontSize}px`,
    '--game-control-line-height': `${theme.controlTypography.lineHeight}px`,
    '--game-control-font-weight': String(theme.controlTypography.fontWeight),
    '--game-control-padding-x': `${theme.controlTypography.horizontalPadding}px`,
    '--game-button-skin': skin(theme.selection.button),
    '--game-button-filled': skin('button-filled'),
    '--game-button-motif': `url("${themeAsset(theme.buttonMotif)}")`,
    '--game-button-text': theme.selection.button === 'button-filled' ? '#fff' : colors.accent,
    '--game-select-outer': skin('select-outer'),
    '--game-select-inner': skin('select-inner'),
    '--game-selector-color': colors.selector,
    '--game-select-arrow': icon(theme.icons.select),
    '--game-circle-skin': skin(theme.selection.circle),
    '--game-circle-menu': skin('circle-menu'),
    '--game-circle-close': skin('circle-close'),
    '--game-circle-move': skin('circle-move'),
    '--game-circle-icon-color': theme.selection.circle === 'circle-filled' ? '#fff' : colors.circle,
    '--game-circle-size': `${theme.circleSize}px`,
    '--game-menu-icon-size': `${theme.menuIconSize}px`,
    '--game-close-icon-size': `${theme.closeIconSize}px`,
    '--game-move-icon-size': `${theme.moveIconSize}px`,
    '--game-selector-height': `${theme.selectorHeight}px`,
    '--game-selector-arrow-color': theme.selectorArrowColor,
    '--game-menu-icon': icon(theme.icons.menu),
    '--game-close-icon': icon(theme.icons.close),
    '--game-move-icon': icon(theme.icons.move),
    '--game-slider-thumb': skin(theme.selection.slider),
    '--game-slider-track': theme.selection.slider === 'slider-live' ? '#fff' : 'rgba(0,0,0,.1490196)',
    '--game-motif': icon(theme.motif.replace(/\.png$/, '')),
  };
  for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
  document.documentElement.dataset.theme = theme.id;
  let fonts = document.getElementById('game-theme-fonts');
  if (!fonts) { fonts = document.createElement('style'); fonts.id = 'game-theme-fonts'; document.head.appendChild(fonts); }
  const family = `Pet-${snapshot.id}-${snapshot.revision}`;
  fonts.textContent = Object.entries(theme.font).map(([key, file]) =>
    `@font-face {font-family:"${family}-${key}";src:url("${themeAsset(file)}") format("truetype");font-weight:100 900;font-style:normal;font-display:block;}`
  ).join('\n');
  document.documentElement.style.setProperty('--game-font', `"${family}-jp", "${family}-cjk", "${family}-kr", sans-serif`);
  document.documentElement.style.setProperty('--game-header-font', `"${family}-header", "${family}-jp", "${family}-cjk", "${family}-kr", sans-serif`);
}
function accept(next: ThemeSnapshot) {
  // Events and command responses can arrive in either order across WebViews.
  if (next.revision <= snapshot.revision) return;
  // Hide the old binder before replacing global CSS and React image sources.
  beforeChanges.forEach(prepare => prepare());
  snapshot = next; theme = next.config; error = '';
  applyStyles(); publish();
}
let initialization: Promise<void> | undefined;
export function initializeThemes() {
  return initialization ??= (async () => {
    await listen<ThemeSnapshot>('pet-theme-changed', event => accept(event.payload));
    try { accept(await invoke<ThemeSnapshot>('get_theme')); }
    catch (reason) { error = `主题读取失败：${String(reason)}`; publish(); }
  })();
}
export async function switchTheme(id: string) {
  try { accept(await invoke<ThemeSnapshot>('set_theme', { id })); }
  catch (reason) { error = `主题切换失败：${String(reason)}`; publish(); throw reason; }
}
applyStyles();
