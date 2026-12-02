export type MotionTrack = { initial: number; clips: Array<{
  start: number; duration: number; end: number; ease: string;
}> };

export function easeValue(name: string, t: number): number {
  switch (name) {
    case 'Linear': return t;
    case 'OutQuad': return 1 - (1 - t) ** 2;
    case 'OutCubic': return 1 - (1 - t) ** 3;
    case 'InQuad': return t * t;
    case 'InOutCubic': return t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case 'InOutQuad': return t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    case 'InOutSine': return (1 - Math.cos(Math.PI * t)) / 2;
    default: throw new Error(`Unsupported game UI easing: ${name}`);
  }
}

export function trackDuration(track: MotionTrack) {
  return Math.max(...track.clips.map(c => c.start + c.duration));
}

export function trackValue(track: MotionTrack, seconds: number): number {
  let previous = track.initial;
  for (const clip of track.clips) {
    if (seconds < clip.start) return previous;
    if (seconds < clip.start + clip.duration) {
      return previous + (clip.end - previous) * easeValue(clip.ease, (seconds - clip.start) / clip.duration);
    }
    previous = clip.end;
  }
  return previous;
}

// Sample original easing at 240Hz and retain exact clip boundaries. Web
// Animations then interpolate these frames, without substituting CSS easings.
export function trackFrames(track: MotionTrack, property: 'transform' | 'opacity'): Keyframe[] {
  const duration = trackDuration(track);
  const times = new Set([0, duration]);
  for (const clip of track.clips) {
    times.add(clip.start); times.add(clip.start + clip.duration);
  }
  for (let i = 1; i < duration * 240; i++) times.add(i / 240);
  return [...times].sort((a,b) => a-b).map(time => {
    const value = trackValue(track, time);
    return { offset: time / duration,
      [property]: property === 'transform' ? `scale(${value})` : value };
  });
}
