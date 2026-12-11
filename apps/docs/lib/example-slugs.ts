export const exampleSlugs = [
  'gradient',
  'holographic-card',
  'triangle-led-front',
  'anti-aliasing',
  'black-hole',
  'optimized-black-hole',
  'earth',
  'atmosphere',
  'fluid',
  'instanced-rendering',
  'batch-rendering',
  'fft-ocean',
  'fft-ocean-surface',
  'raymarched-fractal',
  'glass-fractal',
  'environment-map',
  'transmission',
  'clipping',
  'matcap',
  'video-to-texture',
  'radiance-cascades',
  'agent-radiance-cascades',
  'nextjs-flare',
  'depth-estimation',
  'mnist-classifier',
  'air-painting',
  'tsl-exports',
  'three-tsl',
  'particle-orbit',
  'typegpu-liquid-glass',
  'adaptive-quality',
  'glass-sculpture',
  'spiral-galaxy',
  'liquid-layout',
  'spring-choreography',
  'modular-city',
  'kinetic-sculpture',
  'marble-machine',
  'mechanical-garden',
  'physical-ui',
  'chrome-burst',
] as const;

export type ExampleSlug = (typeof exampleSlugs)[number];

const exampleSlugSet: ReadonlySet<string> = new Set(exampleSlugs);

export function isExampleSlug(slug: string): slug is ExampleSlug {
  return exampleSlugSet.has(slug);
}
