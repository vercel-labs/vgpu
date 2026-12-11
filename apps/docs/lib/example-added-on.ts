import type { ExampleSlug } from './example-slugs';

/**
 * The day each example joined the gallery (YYYY-MM-DD). The gallery and its
 * sidebar list the newest first; a new example only needs its date here.
 */
export const exampleAddedOn = {
  gradient: '2026-07-09',
  'holographic-card': '2026-09-18',
  'triangle-led-front': '2026-07-19',
  'anti-aliasing': '2026-07-20',
  'black-hole': '2026-07-21',
  'optimized-black-hole': '2026-08-20',
  earth: '2026-07-26',
  atmosphere: '2026-09-04',
  fluid: '2026-07-09',
  'instanced-rendering': '2026-07-20',
  'batch-rendering': '2026-07-20',
  'fft-ocean': '2026-07-22',
  'fft-ocean-surface': '2026-07-31',
  'raymarched-fractal': '2026-07-23',
  'glass-fractal': '2026-08-18',
  'environment-map': '2026-07-27',
  transmission: '2026-07-27',
  clipping: '2026-08-21',
  matcap: '2026-09-21',
  'video-to-texture': '2026-09-21',
  'radiance-cascades': '2026-07-27',
  'agent-radiance-cascades': '2026-08-07',
  'nextjs-flare': '2026-07-28',
  'depth-estimation': '2026-07-30',
  'mnist-classifier': '2026-07-30',
  'air-painting': '2026-07-30',
  'tsl-exports': '2026-08-31',
  'three-tsl': '2026-08-30',
  'particle-orbit': '2026-09-02',
  'typegpu-liquid-glass': '2026-09-08',
  'adaptive-quality': '2026-09-02',
  'glass-sculpture': '2026-09-21',
  'spiral-galaxy': '2026-09-21',
  'liquid-layout': '2026-09-29',
  'spring-choreography': '2026-09-29',
  'modular-city': '2026-10-01',
  'kinetic-sculpture': '2026-10-01',
  'marble-machine': '2026-10-01',
  'mechanical-garden': '2026-10-02',
  'physical-ui': '2026-12-08',
  'chrome-burst': '2026-12-11',
} as const satisfies Record<ExampleSlug, string>;

/**
 * Newest first. Examples added on the same day keep the reverse of the order
 * given, so the later entry of the canonical tuple comes first.
 */
export function newestFirst<T extends { readonly slug: ExampleSlug }>(examples: readonly T[]): T[] {
  return examples
    .map((example, index) => ({ example, index }))
    .sort(
      (a, b) =>
        exampleAddedOn[b.example.slug].localeCompare(exampleAddedOn[a.example.slug]) || b.index - a.index,
    )
    .map(({ example }) => example);
}
