// The panel's settings: what the knob, sliders, switches and preset keys
// edit, and what the lamp and the surface read every frame. DOM-free, so React
// renders from it and the renderer reads it without either importing the other.

export type PresetId = 'morning' | 'noon' | 'dusk' | 'night';

export interface Lamp {
  /** 0..1 over the colour-temperature range (warm → cool). */
  readonly temperature: number;
  /** 0..1: how high the lamp hangs above the panel. */
  readonly height: number;
  /** 0..1: lamp brightness. */
  readonly intensity: number;
}

export interface PanelState extends Lamp {
  /** 0..1: how far every surface stands out of the tabletop. */
  readonly depth: number;
  readonly shadows: boolean;
  readonly occlusion: boolean;
  readonly gloss: boolean;
  readonly follow: boolean;
  /** The preset the lamp still matches, or null once a lamp control moved. */
  readonly preset: PresetId | null;
}

export type ValueKey = 'temperature' | 'height' | 'intensity' | 'depth';
export type SwitchKey = 'shadows' | 'occlusion' | 'gloss' | 'follow';

export interface Preset extends Lamp {
  readonly id: PresetId;
  readonly label: string;
}

export const PRESETS: readonly Preset[] = [
  { id: 'morning', label: 'Morning', temperature: 0.3, height: 0.55, intensity: 0.7 },
  { id: 'noon', label: 'Noon', temperature: 0.7, height: 0.95, intensity: 0.9 },
  { id: 'dusk', label: 'Dusk', temperature: 0.06, height: 0.12, intensity: 0.66 },
  { id: 'night', label: 'Night', temperature: 1, height: 0.5, intensity: 0.32 },
];

const LAMP_KEYS = new Set<ValueKey>(['temperature', 'height', 'intensity']);

export const KELVIN_RANGE = [1900, 9500] as const;

export function kelvin(temperature: number): number {
  return Math.round((KELVIN_RANGE[0] + (KELVIN_RANGE[1] - KELVIN_RANGE[0]) * temperature) / 50) * 50;
}

export function presetById(id: PresetId): Preset {
  const preset = PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new Error(`Unknown preset ${id}`);
  return preset;
}

export interface PanelStore {
  getState(): PanelState;
  subscribe(listener: () => void): () => void;
  setValue(key: ValueKey, value: number): void;
  toggle(key: SwitchKey): void;
  applyPreset(id: PresetId): void;
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function createPanelStore(): PanelStore {
  const morning = presetById('morning');
  let state: PanelState = {
    temperature: morning.temperature,
    height: morning.height,
    intensity: morning.intensity,
    depth: 0.5,
    shadows: true,
    occlusion: true,
    gloss: true,
    follow: true,
    preset: 'morning',
  };
  const listeners = new Set<() => void>();

  const commit = (next: PanelState) => {
    if (next === state) return;
    state = next;
    for (const listener of [...listeners]) listener();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setValue(key, value) {
      const next = clamp01(Number.isFinite(value) ? value : state[key]);
      if (next === state[key]) return;
      // Moving a lamp control means the lamp no longer matches its preset.
      commit({ ...state, [key]: next, preset: LAMP_KEYS.has(key) ? null : state.preset });
    },
    toggle(key) {
      commit({ ...state, [key]: !state[key] });
    },
    applyPreset(id) {
      const { temperature, height, intensity } = presetById(id);
      commit({ ...state, temperature, height, intensity, preset: id });
    },
  };
}
