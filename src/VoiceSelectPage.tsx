import { useState } from 'react';
import type { CSSProperties } from 'react';
import { theme, themeAsset, themeDerived, useTheme } from './theme';
import type { CharacterVoiceGroup } from './petControls';

export function VoiceCategoryTabs({ groups, category, onCategoryChange }: {
  groups: CharacterVoiceGroup[]; category: string; onCategoryChange: (id: string) => void;
}) {
  const { revision } = useTheme();
  const [pressedTab, setPressedTab] = useState<string | null>(null);
  const [releasedTab, setReleasedTab] = useState<string | null>(null);
  const underlineStyle = { '--voice-underline': '#62628E',
    '--voice-underline-dot': `url("${themeAsset('ui_999_base_r16_9s.png')}?v=${revision}")`,
  } as CSSProperties;
  return <div className="pet-voice-tabs" style={underlineStyle}>
    <div className="pet-voice-tab-buttons" role="tablist" aria-label="ボイスの分類">
    {groups.map(group => {
      const selected = group.id === category;
      const style = {
        '--voice-tab-color': theme.palette.color1,
        '--voice-tab-selected-color': theme.palette.color3,
        '--voice-tab-base': `url("${themeAsset('ui_999_binder_tab_button_base_horizontal.png')}?v=${revision}")`,
        '--voice-tab-frame': `url("${themeAsset('ui_999_binder_tab_button_frame_horizontal.png')}?v=${revision}")`,
        '--voice-tab-gradation': `url("${themeAsset('ui_999_binder_tab_button_gradation_horizontal.png')}?v=${revision}")`,
      } as CSSProperties;
      const beginPress = () => {
        setReleasedTab(null);
        setPressedTab(group.id);
      };
      const finishPress = () => {
        setPressedTab(null);
        setReleasedTab(group.id);
      };
      return <button key={group.id}
        className={`pet-voice-tab${selected ? ' selected' : ''}${pressedTab === group.id ? ' is-pressed' : ''}${releasedTab === group.id ? ' is-releasing' : ''}`}
        type="button" role="tab" aria-selected={selected} style={style}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          beginPress();
        }}
        onPointerUp={finishPress}
        onPointerCancel={finishPress}
        onLostPointerCapture={() => { if (pressedTab === group.id) finishPress(); }}
        onClick={() => {
          onCategoryChange(group.id);
          if (pressedTab !== group.id) finishPress();
        }}
        onAnimationEnd={event => {
          if (event.animationName === 'pet-voice-tab-release') {
            setReleasedTab(current => current === group.id ? null : current);
          }
        }}>
        <span className="pet-voice-tab-surface">
          <span className="pet-voice-tab-base" />
          <span className="pet-voice-tab-gradation" />
          <span className="pet-voice-tab-frame" />
          {selected && <span className="pet-voice-tab-motif-mask" aria-hidden="true">
            <img className="pet-voice-tab-character-motif" src={`${themeAsset(theme.buttonMotif)}?v=${revision}`} alt="" />
          </span>}
          <span className="pet-voice-tab-label">{group.name}</span>
        </span>
      </button>;
    })}
    </div>
    <span className="pet-voice-tab-underline" aria-hidden="true">
      <span className="pet-voice-tab-underline-start" />
      <span className="pet-voice-tab-underline-line" />
      <span className="pet-voice-tab-underline-end" />
    </span>
  </div>;
}

export function VoiceBinderTranscript({ text }: { text: string }) {
  const { revision } = useTheme();
  const hasText = text.trim().length > 0;
  const style = {
    '--voice-transcript-color': '#62628E',
    '--voice-transcript-decoration': '#62628E',
    '--voice-transcript-motif': `url("${themeAsset(theme.motif)}?v=${revision}")`,
    '--voice-transcript-star': `url("${themeAsset('ui_999_img_kira_02_wh.png')}?v=${revision}")`,
    '--voice-transcript-dot': `url("${themeAsset('ui_999_base_r3_9s.png')}?v=${revision}")`,
    '--voice-transcript-line': `url("${themeAsset('ui_999_base_r1_9s.png')}?v=${revision}")`,
  } as CSSProperties;
  return <div className="pet-voice-transcript-frame" style={style} aria-live="polite">
    <span className="pet-voice-transcript-divider" aria-hidden="true" />
    <span className="pet-voice-transcript-dot left" aria-hidden="true" />
    <span className="pet-voice-transcript-dot right" aria-hidden="true" />
    <span className="pet-voice-transcript-star left" aria-hidden="true" />
    <span className="pet-voice-transcript-star right" aria-hidden="true" />
    {!hasText ? <>
      <img className="pet-voice-transcript-motif left" src={`${themeAsset(theme.motif)}?v=${revision}`} alt="" aria-hidden="true" />
      <img className="pet-voice-transcript-motif center" src={`${themeAsset(theme.motif)}?v=${revision}`} alt="" aria-hidden="true" />
      <img className="pet-voice-transcript-motif right" src={`${themeAsset(theme.motif)}?v=${revision}`} alt="" aria-hidden="true" />
    </> : <div className="pet-voice-transcript-text" lang="ja" aria-label="語音本文" tabIndex={0}>
      <span>{text}</span>
    </div>}
  </div>;
}

export function VoiceSelectPage({ groups, category, selectedVoice, playing, voiceProgress, onPlay, onStop }: {
  groups: CharacterVoiceGroup[]; category: string; selectedVoice: string; playing: boolean; voiceProgress: number;
  onPlay: (file: string, files?: string[], text?: string) => void; onStop: () => void;
}) {
  const { revision } = useTheme();
  const active = groups.find(group => group.id === category);
  return <section className="pet-voice-page" aria-label="ボイス">
    <div className="pet-voice-list" role="tabpanel" aria-label={active?.name || 'ボイス'}>
      {active?.voices.map(voice => {
        const current = playing && selectedVoice === voice.file;
        const rowStyle = {
          '--voice-row-shadow': `url("${themeAsset('ui_999_shadow_btn_r52_9s.png')}?v=${revision}")`,
          '--voice-row-base': `url("${themeAsset('ui_999_base_r52_9s.png')}?v=${revision}")`,
          '--voice-row-outline': `url("${themeAsset('ui_999_outline_w7_r52_9s.png')}?v=${revision}")`,
          '--voice-play-base': `url("${themeAsset('ui_999_base_r32_9s.png')}?v=${revision}")`,
          '--voice-play-outline': `url("${themeAsset('ui_999_outline_w4_r32_9s.png')}?v=${revision}")`,
          '--voice-play-progress-mask': `url("${themeAsset('ui_999_outline_w8_r40_9s.png')}?v=${revision}")`,
          '--voice-wave-mask': `url("${themeAsset('ui_999_pattern_wave_1_wh.png')}?v=${revision}")`,
          '--voice-wave-fill-mask': `url("${themeDerived('voice-wave-fill-mask.png')}?v=${revision}")`,
          '--voice-progress': `${current ? voiceProgress : 0}`,
          '--voice-progress-angle': `${Math.max(0, Math.min(1, current ? voiceProgress : 0)) * 360}deg`,
          '--voice-play-ring': theme.palette.color3,
          '--voice-play-fill': theme.palette.color1,
          '--voice-play-stop-color': theme.palette.color1,
          '--voice-play-icon-mask': `url("${themeAsset(current ? 'ui_999_ico_volume.png' : 'ui_999_ico_music_play.png')}?v=${revision}")`,
          '--voice-row-playing-color': theme.palette.color2,
        } as CSSProperties;
        return <button type="button" key={voice.id} className={`pet-voice-row${current ? ' playing' : ''}`} style={rowStyle} onClick={() => current ? onStop() : onPlay(voice.file, voice.files, voice.text)}>
          <span className="pet-voice-row-shadow" aria-hidden="true" />
          <span className="pet-voice-row-base" aria-hidden="true" />
          <span className="pet-voice-row-playing-base" aria-hidden="true" />
          <span className="pet-voice-row-wave-clip" aria-hidden="true">
            <span className="pet-voice-row-wave-fill" />
          </span>
          <span className="pet-voice-row-outline" aria-hidden="true" />
          <span className="pet-voice-title">{voice.title}</span>
          <span className={`pet-voice-play${current ? ' playing' : ''}`} aria-hidden="true">
            <span className="pet-voice-play-base" />
            <span className="pet-voice-play-outline" />
            <span className="pet-voice-play-track" />
            <span className="pet-voice-play-progress" />
            <span className="pet-voice-play-icon" />
          </span>
        </button>;
      })}
      {!active?.voices.length && <p className="pet-voice-empty">この分類の音声はありません</p>}
    </div>
  </section>;
}
