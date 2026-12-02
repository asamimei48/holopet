import type { AdvancedCombinationTimeline, AdvancedTimelineEvent } from './combinations';

export interface AdvancedTimelineCallbacks {
  playMotion: (file: string) => void;
  playExpression: (file: string) => void;
  setParameter: (id: string, value: number) => void;
}

export class AdvancedCombinationManager {
  private frame: number | null = null;
  private generation = 0;

  start(audio: HTMLAudioElement, timeline: AdvancedCombinationTimeline, callbacks: AdvancedTimelineCallbacks): void {
    this.stop();
    const generation = this.generation;
    const events = [...timeline.events].sort((a, b) => a.atSeconds - b.atSeconds);
    const keyframes = new Map<string, typeof timeline.parameterKeyframes>();
    for (const point of timeline.parameterKeyframes) {
      const points = keyframes.get(point.parameterId) ?? [];
      points.push(point);
      keyframes.set(point.parameterId, points);
    }
    for (const points of keyframes.values()) points.sort((a, b) => a.atSeconds - b.atSeconds);

    let eventIndex = 0;
    const tick = () => {
      if (generation !== this.generation) return;
      const now = audio.currentTime;
      while (eventIndex < events.length && events[eventIndex].atSeconds <= now) {
        this.dispatch(events[eventIndex], callbacks);
        eventIndex++;
      }
      for (const [id, points] of keyframes) {
        const value = interpolateKeyframes(points, now);
        if (value !== undefined) callbacks.setParameter(id, value);
      }
      if (!audio.ended) this.frame = requestAnimationFrame(tick);
      else this.stop();
    };
    this.frame = requestAnimationFrame(tick);
  }

  stop(): void {
    this.generation++;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private dispatch(event: AdvancedTimelineEvent, callbacks: AdvancedTimelineCallbacks): void {
    if (event.type === 'motion') callbacks.playMotion(event.file);
    else callbacks.playExpression(event.file);
  }
}

export function interpolateKeyframes(points: AdvancedCombinationTimeline['parameterKeyframes'], time: number): number | undefined {
  if (!points.length || time < points[0].atSeconds) return undefined;
  let before = points[0];
  for (let index = 1; index < points.length; index++) {
    const after = points[index];
    if (time <= after.atSeconds) {
      const span = after.atSeconds - before.atSeconds;
      if (span <= 0) return after.value;
      const raw = Math.max(0, Math.min(1, (time - before.atSeconds) / span));
      const eased = raw * raw * (3 - 2 * raw);
      return before.value + (after.value - before.value) * eased;
    }
    before = after;
  }
  return before.value;
}
