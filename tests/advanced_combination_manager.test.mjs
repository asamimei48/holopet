import test from 'node:test';
import assert from 'node:assert/strict';
import { AdvancedCombinationManager, interpolateKeyframes } from '../src/advancedCombinationManager.ts';
import { combinationsInScope } from '../src/combinations.ts';

test('parameter keyframes use smooth interpolation and hold the final value', () => {
  const points = [
    { id: 'a', atSeconds: 0, parameterId: 'ParamCheek', value: 0 },
    { id: 'b', atSeconds: 2, parameterId: 'ParamCheek', value: 1 },
  ];
  assert.equal(interpolateKeyframes(points, -0.1), undefined);
  assert.equal(interpolateKeyframes(points, 0), 0);
  assert.equal(interpolateKeyframes(points, 1), 0.5);
  assert.equal(interpolateKeyframes(points, 2), 1);
  assert.equal(interpolateKeyframes(points, 3), 1);
});

test('timeline events dispatch from audio time and stop cancels pending frames', () => {
  let frameId = 0;
  const frames = new Map();
  const originalRequest = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  try {
    const audio = { currentTime: 0, ended: false };
    const fired = [];
    const values = [];
    const manager = new AdvancedCombinationManager();
    manager.start(audio, {
      version: 1,
      events: [
        { id: 'm1', atSeconds: 1, type: 'motion', file: 'motions/a.motion3.json' },
        { id: 'e1', atSeconds: 1.5, type: 'expression', file: 'expressions/a.exp3.json' },
      ],
      parameterKeyframes: [
        { id: 'p1', atSeconds: 0, parameterId: 'ParamTear', value: 0 },
        { id: 'p2', atSeconds: 2, parameterId: 'ParamTear', value: 1 },
      ],
    }, {
      playMotion: file => fired.push(`motion:${file}`),
      playExpression: file => fired.push(`expression:${file}`),
      setParameter: (id, value) => values.push([id, value]),
    });
    const tick = time => {
      audio.currentTime = time;
      const [id, callback] = frames.entries().next().value;
      frames.delete(id);
      callback();
    };
    tick(0);
    tick(1);
    tick(1.5);
    assert.deepEqual(fired, ['motion:motions/a.motion3.json', 'expression:expressions/a.exp3.json']);
    assert.equal(values.at(-1)[1], 0.84375);
    manager.stop();
    assert.equal(frames.size, 0);
  } finally {
    globalThis.requestAnimationFrame = originalRequest;
    globalThis.cancelAnimationFrame = originalCancel;
  }
});

test('ordinary and advanced custom combinations remain in separate scopes', () => {
  const base = { text: '', voice: '', motion: '', expression: '', lipSync: true, systemEvents: [] };
  const items = [
    { ...base, id: 'plain', name: 'Plain', category: 'custom' },
    { ...base, id: 'timeline', name: 'Timeline', category: 'advanced-custom', timeline: { version: 1, events: [], parameterKeyframes: [] } },
    { ...base, id: 'older-timeline', name: 'Older Timeline', category: 'custom', timeline: { version: 1, events: [], parameterKeyframes: [] } },
  ];
  assert.deepEqual(combinationsInScope(items, 'custom').map(item => item.id), ['plain']);
  assert.deepEqual(combinationsInScope(items, 'advanced').map(item => item.id), ['timeline', 'older-timeline']);
});
