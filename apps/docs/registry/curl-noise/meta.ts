import type { PrimitiveItemMeta } from '../../lib/item-meta';

/** Registry record of the curl noise primitive. */
export const meta = {
  slug: 'curl-noise',
  title: 'Curl noise',
  kind: 'primitive',
  category: 'noise',
  uses: ['improved-perlin-noise'],
  description:
    'Divergence-free velocity fields for smoke, dust and particles: the curl of three Perlin noise potentials, so the flow has no sources or sinks and particles swirl without bunching up, moving with time. A WGSL function with no bindings, plus the same function in TypeScript.',
  dependencies: [],
  files: {
    wgsl: 'curl-noise.wgsl',
    typescript: 'curl-noise.ts',
    page: ['page.tsx', 'demo/flow-view.ts', 'demo/flow.wgsl'],
    tests: ['curl-noise.test.ts', 'gpu.test.ts', 'reference.ts', 'probe.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Curl-Noise for Procedural Fluid Flow',
      authors: ['Robert Bridson', 'Jim Hourihan', 'Marcus Nordenstam'],
      year: 2007,
      venue: 'ACM Transactions on Graphics 26(3) (SIGGRAPH 2007)',
      url: 'https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf',
      doi: 'https://doi.org/10.1145/1276377.1276435',
      note: 'Section 2: the velocity is the curl of a vector potential whose three components are uncorrelated noises; the paper\'s boundary modulation (section 2.4) is not part of this item.',
    },
  ],
  derivation: {
    equations: [
      'psi_i(p, t) = perlinNoise3(p + t drift_i, seed + i), i = 0, 1, 2',
      'drift_0 = (0.31, 0.17, 0.47), drift_1 = (-0.23, 0.41, 0.13), drift_2 = (0.19, -0.37, 0.29)',
      'v = curl psi = (d psi_2/dy - d psi_1/dz, d psi_0/dz - d psi_2/dx, d psi_1/dx - d psi_0/dy)',
      'div v = 0 at every time (the divergence of a curl is zero)',
    ],
    note: 'The paper takes the three noises as "the same noise function evaluated at large offsets"; this item uses three seeds of the same noise instead. They are independent because improved-perlin-noise hashes the seed before it meets a coordinate (an unhashed seed would make the three components one field displaced by 0, 1 and 2 cells). The partial derivatives come from perlinNoise3Gradient, the analytic gradient, not from differences. The roadmap names an extraction from the gallery example `atmosphere` (curl-noise.wgsl); the item was written from the paper instead, against the frozen perlinNoise3Gradient of improved-perlin-noise.',
  },
  licence: 'MIT',
  provenance:
    'Written for the registry on 2026-12-12 from the paper: contract first, then a reference that takes the curl by central differences of the Perlin reference potential (reference.ts), then the WGSL and the TypeScript twin with the analytic gradient, both compared with it.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [{ searched: 'Bridson, curl noise, divergence-free noise', result: 'none found' }],
    copied: [],
  },
  // Not measured: three perlinNoise3Gradient per call; the page traces 29 of them per pixel.
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
