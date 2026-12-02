// Keep the previous 500px-wide view as the scale reference, independently
// of the native window size and the WebGL resolution/DPI setting.
export const PET_REFERENCE_SIZE = 500;
export type PetBounds = { halfWidth: number; halfHeight: number };

export function petWindowSize(zoom: number, bounds: PetBounds | null) {
  const pixelsPerUnit = PET_REFERENCE_SIZE * zoom / 2;
  return {
    width: Math.max(200, Math.ceil(Math.max(500 * zoom / 1.5,
      2 * (bounds?.halfWidth ?? 0) * pixelsPerUnit) + 48)),
    height: Math.max(300, Math.ceil(Math.max(750 * zoom / 1.5,
      2 * (bounds?.halfHeight ?? 0) * pixelsPerUnit) + 48)),
  };
}

export function referenceZoom(zoom: number, width: number, height: number, reference: number) {
  return zoom * reference / Math.max(1, Math.min(width, height));
}
