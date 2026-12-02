export type WavePoint = { x: number; y: number; radius: number };


export function interpolateWavePoints(
  vertices: Array<{ start: { x: number; y: number }; end: { x: number; y: number }; radius: number }>,
  seconds: number,
  duration: number,
): WavePoint[] {
  const progress = ((seconds % duration) + duration) % duration / duration;
  return vertices.map(({ start, end, radius }) => ({
    x: start.x + (end.x - start.x) * progress,
    y: start.y + (end.y - start.y) * progress,
    radius,
  }));
}
