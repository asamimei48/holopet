export interface TouchRegion { id: string; name: string; drawableIds?: readonly string[] }

export function drawableIdsForRegion(region: TouchRegion): readonly string[] {
  return region.drawableIds ?? [region.id];
}

export function isTouchDrawableVisible(isVisible: boolean, opacity: number): boolean {
  return isVisible && opacity > 0.01;
}

export function pointInDrawableTriangles(
  x: number,
  y: number,
  vertices: ArrayLike<number>,
  indices: ArrayLike<number>,
): boolean {
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 2, b = indices[i + 1] * 2, c = indices[i + 2] * 2;
    const ax = vertices[a], ay = vertices[a + 1];
    const bx = vertices[b], by = vertices[b + 1];
    const cx = vertices[c], cy = vertices[c + 1];
    const ab = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const bc = (cx - bx) * (y - by) - (cy - by) * (x - bx);
    const ca = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
    if ((ab >= -1e-7 && bc >= -1e-7 && ca >= -1e-7) ||
        (ab <= 1e-7 && bc <= 1e-7 && ca <= 1e-7)) return true;
  }
  return false;
}

export function drawableTriangleHitScreen(
  x: number,
  y: number,
  vertices: ArrayLike<number>,
  indices: ArrayLike<number>,
  project: (x: number, y: number) => readonly [number, number],
): boolean {
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = project(vertices[indices[i] * 2], vertices[indices[i] * 2 + 1]);
    const b = project(vertices[indices[i + 1] * 2], vertices[indices[i + 1] * 2 + 1]);
    const c = project(vertices[indices[i + 2] * 2], vertices[indices[i + 2] * 2 + 1]);
    if (pointInDrawableTriangles(x, y, [a[0], a[1], b[0], b[1], c[0], c[1]], [0, 1, 2])) return true;
  }
  return false;
}
