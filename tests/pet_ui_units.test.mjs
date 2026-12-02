import test from 'node:test';
import assert from 'node:assert/strict';
import { petWindowSize, referenceZoom } from '../src/petViewport.ts';
import { trackValue, trackDuration, trackFrames } from '../src/uiMotion.ts';
import { interpolateWavePoints } from '../src/headerWave.ts';

test('pet window keeps the 500px reference and grows with the mesh bounds', () => {
  // No bounds: the old 500x750 layout at the 1.5 default zoom, plus the 24px margin.
  assert.deepEqual(petWindowSize(1.5, null), { width: 548, height: 798 });
  assert.deepEqual(petWindowSize(0.3, null), { width: 200, height: 300 });
  // Bounds win over the reference once the mesh is larger than it.
  assert.deepEqual(petWindowSize(1.5, { halfWidth: 0.8, halfHeight: 1.4 }), { width: 648, height: 1098 });
  assert.deepEqual(petWindowSize(4, { halfWidth: 2, halfHeight: 3 }), { width: 4048, height: 6048 });
});

test('reference zoom is derived from the shorter window side', () => {
  assert.equal(referenceZoom(1.5, 500, 900, 500), 1.5);
  assert.equal(referenceZoom(1.5, 900, 400, 500), 1.875);
  // Never divide by zero.
  assert.equal(referenceZoom(2, 0, 0, 500), 1000);
});

const track = {
  initial: 0,
  clips: [
    { start: 0, duration: 0.1, end: 1, ease: 'Linear' },
    { start: 0.1, duration: 0.1, end: 0, ease: 'Linear' },
  ],
};

const close = (actual, expected) => Math.abs(actual - expected) < 1e-9;

test('motion tracks sample per clip and clamp outside the timeline', () => {
  assert.equal(trackDuration(track), 0.2);
  assert.equal(trackValue(track, 0), 0);
  assert.ok(close(trackValue(track, 0.05), 0.5));
  assert.equal(trackValue(track, 0.1), 1);
  assert.ok(close(trackValue(track, 0.15), 0.5));
  assert.equal(trackValue(track, 0.2), 0);
  // A track keeps its last value past the end instead of restarting.
  assert.equal(trackValue(track, 5), 0);
});

test('motion keyframes stay ordered and hit every clip boundary', () => {
  const frames = trackFrames(track, 'transform');
  assert.deepEqual(frames[0], { offset: 0, transform: 'scale(0)' });
  assert.deepEqual(frames.at(-1), { offset: 1, transform: 'scale(0)' });
  assert.equal(frames.find(frame => frame.offset === 0.5)?.transform, 'scale(1)');
  for (let index = 1; index < frames.length; index++)
    assert.ok(frames[index].offset > frames[index - 1].offset);
});

test('header waves interpolate and wrap with the loop duration', () => {
  const vertices = [{ start: { x: 0, y: 0 }, end: { x: 10, y: 20 }, radius: 5 }];
  assert.deepEqual(interpolateWavePoints(vertices, 0, 4), [{ x: 0, y: 0, radius: 5 }]);
  assert.deepEqual(interpolateWavePoints(vertices, 2, 4), [{ x: 5, y: 10, radius: 5 }]);
  assert.deepEqual(interpolateWavePoints(vertices, 4, 4), [{ x: 0, y: 0, radius: 5 }]);
  assert.deepEqual(interpolateWavePoints(vertices, -1, 4), [{ x: 7.5, y: 15, radius: 5 }]);
});
