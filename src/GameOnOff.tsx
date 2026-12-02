import { useId, type CSSProperties } from 'react';
import { theme, themeAsset, themeDerived, useTheme } from './theme';

export function GameOnOff({ label, value, onChange, disabled = false }: {
  label: string;
  value: boolean;
  onChange: (enabled: boolean) => void;
  disabled?: boolean;
}) {
  useTheme();
  const name = useId();
  const radio = theme.radio;
  const style = {
    '--radio-size': `${radio.size}px`,
    '--radio-font-size': `${radio.fontSize}px`,
    '--radio-width': `${radio.optionWidth}px`,
    '--radio-gap': `${radio.gap}px`,
    '--radio-on-icon': `url("${themeDerived(radio.onIcon)}")`,
    '--radio-off-icon': `url("${themeAsset(radio.offIcon)}")`,
  } as CSSProperties;
  return <div className={`game-on-off${disabled ? ' is-disabled' : ''}`} role="radiogroup" aria-label={label} style={style}>
    {[true, false].map(enabled => <label className="game-radio-option" key={String(enabled)}>
      <input type="radio" name={name} value={enabled ? 'on' : 'off'} disabled={disabled}
        checked={value === enabled} onChange={() => onChange(enabled)} />
      <span className="game-radio-face">
        <span className="game-radio-icon" aria-hidden="true" />
        <span>{enabled ? 'ON' : 'OFF'}</span>
      </span>
    </label>)}
  </div>;
}
