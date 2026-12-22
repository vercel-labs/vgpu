import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'volume-lighting',
  title: 'Volume lighting',
  category: 'lighting',
  kind: 'primitive',
  description: 'Shade smoke, fire and clouds in a box from the sun, the sky and their own glow, and get that glow back as a lamp for the rest of the scene.',
  dependencies: ['vgpu'],
  files: {
    wgsl: 'volume-lighting.wgsl',
    typescript: 'volume-lighting.ts',
    passes: ['passes/rows.wgsl', 'passes/lamp.wgsl', 'passes/light.wgsl'],
    page: ['page.tsx', 'demo/view.ts', 'demo/view.wgsl', 'demo/puff.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts', 'fill.wgsl'],
  },
  sources: [
    { title: 'Oz: The Great and Volumetric', authors: ['Magnus Wrenninge', 'Chris Kulla', 'Viktor Lundqvist'], year: 2013, doi: '10.1145/2504459.2504518', term: 'sunlight after several bounces, as octaves' },
  ],
  derivation: {
    equations: [
      'lamp: power = Σ j dV; position and radius are the mean and the spread of the glow, weighted by luminance',
      'rgb = power / (4π (d² + r²)) · exp(−∫ extinction) + sky · open; a = ∫ extinction towards the sun',
      'sun(τ, c) = Σ 0.45^i · phase(c, 0.5^i) · exp(−0.4^i τ), i = 0..3',
      'phase = 0.65 HG(c, 0.62) + 0.35 HG(c, −0.25)',
    ],
    note: 'By hand: 1.3 of extinction per metre over 2 m towards the sun stores 2.6. A lamp of power 1 seen from 1 m gives 1 / 4π = 0.0796, radius aside.',
  },
  licence: 'MIT',
  provenance: 'The light grid and the lamp are original. The octave sum follows the published equation with our own constants; no code copied.',
  frameMs: null,
} as const satisfies PrimitiveItemMeta;
