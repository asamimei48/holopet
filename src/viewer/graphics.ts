export interface GraphicsSettings {
  renderScale: number;
  maskSize: number;
  highPrecisionMask: boolean;
  textureFilter: 'linear' | 'trilinear';
  anisotropy: number;
  fps: number;
}

export interface GraphicsInfo {
  width: number;
  height: number;
  maxAnisotropy: number;
  maxTextureSize: number;
  hasMasks: boolean;
}

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  renderScale: 1, maskSize: 256, highPrecisionMask: false,
  textureFilter: 'trilinear', anisotropy: 1, fps: 60,
};
export const GRAPHICS_KEY = 'pet.graphics.v1';

export function normalizeGraphics(value: Partial<GraphicsSettings>): GraphicsSettings {
  const pick = (v: number | undefined, options: number[], fallback: number) =>
    v !== undefined && options.includes(v) ? v : fallback;
  return {
    renderScale: pick(value.renderScale, [0.75, 1, 1.5, 2], 1),
    maskSize: pick(value.maskSize, [256, 512, 1024, 2048], 256),
    highPrecisionMask: value.highPrecisionMask === true,
    textureFilter: value.textureFilter === 'linear' ? 'linear' : 'trilinear',
    anisotropy: pick(value.anisotropy, [1, 2, 4, 8, 16], 1),
    fps: pick(value.fps, [0, 30, 60, 120, 144], 60),
  };
}

export function readGraphics(): GraphicsSettings {
  try { return normalizeGraphics(JSON.parse(localStorage.getItem(GRAPHICS_KEY) || '{}') ?? {}); }
  catch { return { ...DEFAULT_GRAPHICS }; }
}
