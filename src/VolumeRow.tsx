import { themeAsset } from './theme';

type VolumeRowProps = {
  label: string;
  value: number;
  onChange: (value: number) => void;
};

const step = 1 / 160;

export function VolumeRow({ label, value, onChange }: VolumeRowProps) {
  const current = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const valueText = String(Math.round(current * 100));
  const adjust = (delta: number) => onChange(Math.max(0, Math.min(1, current + delta * step)));

  return (
    <div className="pet-volume-row">
      <span className="pet-volume-panel" aria-hidden="true" />
      <span className="pet-volume-label">{label}</span>
      <div className="pet-volume-control">
        <button className="pet-volume-step is-minus" type="button" aria-label={`${label}减小`}
          disabled={current <= 0} onClick={() => adjust(-1)}>
          <img className="pet-volume-step-shadow" src={themeAsset('ui_999_shadow_btn_r44_9s.png')} alt="" />
          <span className="pet-volume-step-base" style={{ maskImage: `url("${themeAsset('ui_999_base_r44_9s.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_base_r44_9s.png')}")` }} />
          <span className="pet-volume-step-outline" style={{ maskImage: `url("${themeAsset('ui_999_outline_w6_r44_9s.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_outline_w6_r44_9s.png')}")` }} />
          <span className="pet-volume-step-icon" style={{ maskImage: `url("${themeAsset('ui_999_ico_minus.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_ico_minus.png')}")` }} />
        </button>
        <div className="pet-volume-slider">
          <div className="pet-volume-range-area">
            <div className="pet-volume-track" />
            <div className="pet-volume-fill" style={{ width: `${current * 100}%` }} />
            <div className="pet-volume-handle" style={{ left: `${current * 100}%` }} aria-hidden="true">
              <img className="pet-volume-handle-shadow" src={themeAsset('ui_999_shadow_b8_a35_r28_9s.png')} alt="" />
              <span className="pet-volume-handle-base" style={{ maskImage: `url("${themeAsset('ui_999_base_r44_9s.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_base_r44_9s.png')}")` }} />
              <span className="pet-volume-handle-outline" style={{ maskImage: `url("${themeAsset('ui_999_outline_w6_r44_9s.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_outline_w6_r44_9s.png')}")` }} />
            </div>
            <input className="pet-volume-input" type="range" min="0" max="1" step={step}
              value={current} aria-label={label} onChange={event => onChange(Number(event.currentTarget.value))} />
          </div>
        </div>
        <button className="pet-volume-step is-plus" type="button" aria-label={`${label}增加`}
          disabled={current >= 1} onClick={() => adjust(1)}>
          <img className="pet-volume-step-shadow" src={themeAsset('ui_999_shadow_btn_r44_9s.png')} alt="" />
          <span className="pet-volume-step-base" style={{ maskImage: `url("${themeAsset('ui_999_base_r44_9s.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_base_r44_9s.png')}")` }} />
          <span className="pet-volume-step-outline" style={{ maskImage: `url("${themeAsset('ui_999_outline_w6_r44_9s.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_outline_w6_r44_9s.png')}")` }} />
          <span className="pet-volume-step-icon" style={{ maskImage: `url("${themeAsset('ui_999_ico_plus.png')}")`, WebkitMaskImage: `url("${themeAsset('ui_999_ico_plus.png')}")` }} />
        </button>
      </div>
      <span className="pet-volume-value" style={{ fontSize: `${Math.min(19.2, 48 / valueText.length)}px` }}
        aria-label={`${label}当前数值 ${valueText}`}>{valueText}</span>
    </div>
  );
}
