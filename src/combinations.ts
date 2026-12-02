export interface VoiceCombination {
  id: string;
  name: string;
  text: string;
  voice: string;
  motion: string;
  expression: string;
  lipSync: boolean;
  systemEvents: { screen: string; type: string; weight: number }[];
  sourceIds?: { motionAssetId?: string };
  category?: 'character' | 'system' | 'custom' | 'advanced-custom';
  timeline?: AdvancedCombinationTimeline;
}

export type AdvancedTimelineEvent =
  | { id: string; atSeconds: number; type: 'motion'; file: string }
  | { id: string; atSeconds: number; type: 'expression'; file: string };

export interface AdvancedParameterKeyframe {
  id: string;
  atSeconds: number;
  parameterId: 'ParamTear' | 'ParamCheek' | 'ParamCheek2';
  value: number;
}

export interface AdvancedCombinationTimeline {
  version: 1;
  events: AdvancedTimelineEvent[];
  parameterKeyframes: AdvancedParameterKeyframe[];
}
export type CombinationScope = 'character' | 'system' | 'custom' | 'advanced';
export function combinationsInScope(items: VoiceCombination[], scope: CombinationScope) {
  return items.filter(c => scope === 'advanced'
    ? c.category === 'advanced-custom' || !!c.timeline
    : scope === 'custom' ? c.category === 'custom' && !c.timeline
    : scope === 'system' ? c.category !== 'custom' && c.systemEvents.length > 0
      : c.category !== 'custom' && c.category !== 'advanced-custom' && c.systemEvents.length === 0);
}
export interface CombinationManifest {
  version: number;
  characterId: string;
  characterName: string;
  defaults: { motion: string; expression: string };
  combinations: VoiceCombination[];
}

export function resolveMotionFile(target: string, motions: { file: string }[], sourceId?: string): string | undefined {
  const normalized = target.replace(/\\/g, '/').toLowerCase();
  const byPath = new Map(motions.map(x => [x.file.replace(/\\/g, '/').toLowerCase(), x.file]));
  const byName = new Map(motions.map(x => [x.file.split(/[\\/]/).pop()!.toLowerCase(), x.file]));
  return byPath.get(normalized)
    ?? byName.get(normalized.split('/').pop()!)
    ?? (sourceId ? byName.get(`${sourceId}.motion3.json`.toLowerCase()) : undefined);
}

// Match shared combination entries to the selected outfit's local motion files.
export function availableCombinations(manifest: CombinationManifest | null | undefined,
  motions: { file: string }[], expressions: { file: string }[], voices: { file: string }[]): VoiceCombination[] {
  if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.combinations)) return [];
  const e = new Set(expressions.map(x => x.file.replace(/\\/g, '/').toLowerCase()));
  const v = new Set(voices.map(x => x.file.replace(/\\/g, '/').toLowerCase()));
  return manifest.combinations.flatMap(c => {
    if (typeof c.id !== 'string' || typeof c.text !== 'string') return [];
    const voicePath = c.voice?.replace(/\\/g, '/').toLowerCase();
    if (c.timeline) {
      if (c.timeline.version !== 1 || !Array.isArray(c.timeline.events)
        || !Array.isArray(c.timeline.parameterKeyframes) || !voicePath || !v.has(voicePath)) return [];
      const validEvents = c.timeline.events.every(event => Number.isFinite(event.atSeconds) && event.atSeconds >= 0
        && (event.type === 'motion'
          ? !!resolveMotionFile(event.file, motions)
          : event.type === 'expression' && e.has(event.file.replace(/\\/g, '/').toLowerCase())));
      const validKeyframes = c.timeline.parameterKeyframes.every(point => Number.isFinite(point.atSeconds)
        && point.atSeconds >= 0 && Number.isFinite(point.value)
        && ['ParamTear', 'ParamCheek', 'ParamCheek2'].includes(point.parameterId));
      if (!validEvents || !validKeyframes) return [];
      return [{ ...c, motion: '', expression: '' }];
    }
    const motion = resolveMotionFile(c.motion, motions, c.sourceIds?.motionAssetId);
    if (!motion || !e.has(c.expression.replace(/\\/g, '/').toLowerCase())
      || !v.has(c.voice.replace(/\\/g, '/').toLowerCase())) return [];
    return [{ ...c, motion }];
  });
}

export function randomCombination(items: VoiceCombination[], previous: string, random = Math.random): VoiceCombination | undefined {
  const candidates = items.length > 1 ? items.filter(x => x.id !== previous) : items;
  return candidates[Math.floor(random() * candidates.length)];
}
