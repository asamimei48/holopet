import { PillSelect } from './PillSelect';
import { GameOnOff } from './GameOnOff';
import { DEFAULT_GRAPHICS, type GraphicsSettings } from './viewer/graphics';
import type { ControlState } from './petControls';

export function GraphicsPanel({ state, onChange, onBack, showBack = true }: {
  state: ControlState;
  onChange: (patch: Partial<GraphicsSettings>) => void;
  onBack: () => void;
  showBack?: boolean;
}) {
  const g = state.graphics;
  const info = state.graphicsInfo;
  return <div className="pet-controls-panel">
    {showBack && <div className="pet-menu-heading">
      <span className="pet-menu-title">图形设置</span>
      <button className="pet-btn-xs" onClick={onBack}>返回控制</button>
    </div>}
    <p className="pet-setting-note">修改即时生效并自动保存，不会打断动作。</p>
    <label className="pet-setting-row">渲染分辨率
      <PillSelect aria-label="渲染分辨率" value={g.renderScale} onChange={e => onChange({renderScale: Number(e.target.value)})}>
        {[0.75, 1, 1.5, 2].map(v => <option key={v} value={v}>{v}×{v === 1 ? '（当前默认）' : ''}</option>)}
      </PillSelect>
    </label>
    <label className="pet-setting-row">遮罩分辨率
      <PillSelect aria-label="遮罩分辨率" value={g.maskSize} disabled={info?.hasMasks === false}
        onChange={e => onChange({maskSize: Number(e.target.value)})}>
        {[256, 512, 1024, 2048].map(v => <option key={v} value={v} disabled={!!info && v > info.maxTextureSize}>{v} × {v}</option>)}
      </PillSelect>
    </label>
    <div className="pet-setting-row">高精度遮罩
      <GameOnOff label="高精度遮罩" value={g.highPrecisionMask} disabled={info?.hasMasks === false}
        onChange={enabled => onChange({highPrecisionMask: enabled})} />
    </div>
    <label className="pet-setting-row">纹理过滤
      <PillSelect aria-label="纹理过滤" value={g.textureFilter}
        onChange={e => onChange({textureFilter: e.target.value as GraphicsSettings['textureFilter']})}>
        <option value="trilinear">三线性（默认）</option><option value="linear">双线性</option>
      </PillSelect>
    </label>
    <label className="pet-setting-row">各向异性过滤
      <PillSelect aria-label="各向异性过滤" value={g.anisotropy} onChange={e => onChange({anisotropy: Number(e.target.value)})}>
        {[1, 2, 4, 8, 16].map(v => <option key={v} value={v} disabled={!!info && v > info.maxAnisotropy}>
          {v === 1 ? '关闭' : `${v}×`}</option>)}
      </PillSelect>
    </label>
    <label className="pet-setting-row">帧率上限
      <PillSelect aria-label="帧率上限" value={g.fps} onChange={e => onChange({fps: Number(e.target.value)})}>
        {[30, 60, 120, 144, 0].map(v => <option key={v} value={v}>{v ? `${v} FPS` : '跟随屏幕刷新'}</option>)}
      </PillSelect>
    </label>
    <p className="pet-setting-note">{info ? `实际渲染 ${info.width} × ${info.height} 像素；各向异性上限 ${info.maxAnisotropy}×。` : '等待模型加载…'}
      {info?.hasMasks === false ? '此模型没有网格遮罩。' : ''}<br />
      2× 分辨率绘制约 4 倍像素；提高遮罩精度也会增加显卡负担。人物大小不变。
    </p>
    <button className="pet-btn-xs" onClick={() => onChange(DEFAULT_GRAPHICS)}>恢复原画质设置</button>
  </div>;
}
