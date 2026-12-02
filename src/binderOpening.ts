import { trackValue, type MotionTrack } from './uiMotion';

type Point = { x: number; y: number };
type Matrix = [number, number, number, number, number, number, number, number, number];
type Opening = {
  slide: MotionTrack; rootZ: MotionTrack; backgroundY: MotionTrack; contentY: MotionTrack;
  backgroundAlpha: MotionTrack; ringAlpha: MotionTrack; spineAlpha: MotionTrack;
  geometry: {
    rootWidth: number; height: number; contentX: number; contentWidth: number;
    rootPivot: Point; backgroundPivot: Point; contentPivot: Point;
  };
  projection: { focalLengthUnits: number; cameraOffsetFromRootPivot: number[]; depthScale: number };
};
type Layout = { page: { x: number; y: number; width: number; height: number } };

function multiply(a: Matrix, b: Matrix): Matrix {
  return a.map((_, index) => {
    const row = Math.floor(index / 3) * 3, col = index % 3;
    return a[row] * b[col] + a[row + 1] * b[col + 3] + a[row + 2] * b[col + 6];
  }) as Matrix;
}

// Work entirely in the ORIGINAL prefab's units. Local Y rotation is applied
// first, followed by BinderContentSizeRoot's local X slide, then the parent's
// Z rotation, then the game camera. The source-to-desktop map comes LAST.
function projectPlane(root: Point, pivot: Point, slide: number, unityZ: number,
  unityY: number, camera: Point, focal: number, depthScale: number): Matrix {
  // Flipping Unity's upward Y to screen-down Y reverses the Z rotation.
  const z = -unityZ * Math.PI / 180, y = unityY * Math.PI / 180;
  const cz = Math.cos(z), sz = Math.sin(z), cy = Math.cos(y), sy = Math.sin(y);
  const offsetX = pivot.x * (1 - cy) + slide - root.x;
  const ax = cz * cy, ay = -sz;
  const ac = root.x + cz * offsetX + sz * root.y;
  const bx = sz * cy, by = cz;
  const bc = root.y + sz * offsetX - cz * root.y;
  // Unity's camera looks along +Z; +Y rotation brings the right edge closer.
  const wx = -sy * depthScale / focal, w0 = 1 - wx * pivot.x;
  // projected = camera + (point - camera) / w.
  // Both the x coefficient and the constant use +camera * (w - 1).
  return [
    ax + camera.x * wx, ay, ac + camera.x * (w0 - 1),
    bx + camera.y * wx, by, bc + camera.y * (w0 - 1),
    wx, 0, w0,
  ];
}

function cssMatrix(h: Matrix): string {
  // Embed the 2D homography in CSS's column-major 4x4 format. Project whole
  // planes so scroll masks/opacity cannot flatten individual 3D children.
  const matrix = [h[0], h[3], 0, h[6], h[1], h[4], 0, h[7],
    0, 0, 1, 0, h[2], h[5], 0, h[8]];
  return `matrix3d(${matrix.map(value => Math.abs(value) < 1e-12 ? 0 : value).join(',')})`;
}

export function binderOpeningFrame(opening: Opening, layout: Layout, seconds: number) {
  const { page } = layout, { geometry: g, projection: p } = opening;
  const root = { x: g.rootWidth * g.rootPivot.x, y: g.height * (1 - g.rootPivot.y) };
  const camera = {
    x: root.x + p.cameraOffsetFromRootPivot[0],
    y: root.y + p.cameraOffsetFromRootPivot[1],
  };
  // page.x already IS ContentSizeRoot's left edge. Do not add contentX a
  // second time. Page dimensions can stretch independently of sprite scale.
  const sx = page.width / g.contentWidth, sy = page.height / g.height;
  const tx = page.x - sx * g.contentX, ty = page.y;
  const toDesktop: Matrix = [sx, 0, tx, 0, sy, ty, 0, 0, 1];
  const toSource: Matrix = [1 / sx, 0, -tx / sx, 0, 1 / sy, -ty / sy, 0, 0, 1];
  const slide = trackValue(opening.slide, seconds), rootZ = trackValue(opening.rootZ, seconds);
  const plane = (pivot: Point, angle: number) => cssMatrix(multiply(toDesktop,
    multiply(projectPlane(root, pivot, slide, rootZ, angle, camera, p.focalLengthUnits, p.depthScale), toSource)));
  // Original Awake's Start callback switches both pages to left-center,
  // overriding the prefab pivots. End restores stretch/center at .4s, when
  // all tracks are zero and this projection is identity for either pivot.
  const pivot = (value: Point) => ({
    x: g.contentX + g.contentWidth * value.x, y: g.height * (1 - value.y),
  });
  return {
    background: plane(pivot(g.backgroundPivot), trackValue(opening.backgroundY, seconds)),
    content: plane(pivot(g.contentPivot), trackValue(opening.contentY, seconds)),
    fixtures: plane(root, 0),
    backgroundAlpha: trackValue(opening.backgroundAlpha, seconds),
    spineAlpha: trackValue(opening.spineAlpha, seconds),
    ringAlpha: trackValue(opening.ringAlpha, seconds),
  };
}
