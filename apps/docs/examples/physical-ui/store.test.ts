import { expect, test, vi } from 'vitest';

import { createPanelStore, kelvin, KELVIN_RANGE, PRESETS, presetById } from './store';

test('starts on the Morning preset with every switch on', () => {
  const state = createPanelStore().getState();
  const morning = presetById('morning');
  expect(state).toMatchObject({
    temperature: morning.temperature,
    height: morning.height,
    intensity: morning.intensity,
    preset: 'morning',
    shadows: true,
    occlusion: true,
    gloss: true,
    follow: true,
  });
});

test('moving a lamp control clears the preset; depth keeps it', () => {
  const store = createPanelStore();
  store.setValue('depth', 0.8);
  expect(store.getState()).toMatchObject({ depth: 0.8, preset: 'morning' });
  store.setValue('height', 0.9);
  expect(store.getState()).toMatchObject({ height: 0.9, preset: null });
});

test('clamps values and ignores non-finite input', () => {
  const store = createPanelStore();
  store.setValue('intensity', 4);
  expect(store.getState().intensity).toBe(1);
  store.setValue('intensity', -1);
  expect(store.getState().intensity).toBe(0);
  store.setValue('intensity', Number.NaN);
  expect(store.getState().intensity).toBe(0);
});

test('applies presets and toggles, notifying subscribers only on change', () => {
  const store = createPanelStore();
  const listener = vi.fn();
  const unsubscribe = store.subscribe(listener);
  store.applyPreset('dusk');
  const { temperature, height, intensity } = presetById('dusk');
  expect(store.getState()).toMatchObject({ temperature, height, intensity, preset: 'dusk' });
  store.toggle('shadows');
  expect(store.getState().shadows).toBe(false);
  store.setValue('depth', store.getState().depth);
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  store.toggle('gloss');
  expect(listener).toHaveBeenCalledTimes(2);
});

test('maps temperature onto the Kelvin range in 50 K steps', () => {
  expect(kelvin(0)).toBe(KELVIN_RANGE[0]);
  expect(kelvin(1)).toBe(KELVIN_RANGE[1]);
  expect(kelvin(0.5) % 50).toBe(0);
  expect(PRESETS.map((preset) => preset.id)).toEqual(['morning', 'noon', 'dusk', 'night']);
});
