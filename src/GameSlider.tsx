import type { CSSProperties, InputHTMLAttributes } from 'react';

// Preserve the native range's pointer, keyboard, min/max and step behavior.
export function GameSlider({ value, min = 0, max = 100, style, ...props }:
  InputHTMLAttributes<HTMLInputElement>) {
  const fraction = Math.max(0, Math.min(1, (Number(value) - Number(min)) / (Number(max) - Number(min) || 1)));
  return <input {...props} type="range" value={value} min={min} max={max}
    style={{ ...style, '--range-fill': `${fraction * 100}%` } as CSSProperties} />;
}
