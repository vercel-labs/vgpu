import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'mis-path-tracer',
  kind: 'primitive',
  title: 'Multiple importance path tracing',
  category: 'raytracing',
  description:
    'Step through rays and material requests in your own shader or accumulate radiance with the supplied passes. The four plates show reflections of progressively larger emitters.',
  dependencies: ['vgpu'],
  uses: ['sah-bvh', 'ray-primitive-intersections', 'ggx-microfacet-brdf', 'ggx-vndf-sampling', 'owen-scrambled-sobol'],
  files: {
    wgsl: 'mis-path-tracer.wgsl',
    passes: ['passes/trace.wgsl', 'passes/accumulate.wgsl'],
    typescript: 'mis-path-tracer.ts',
    page: ['page.tsx', 'demo/plates.ts', 'demo/picture.ts', 'demo/display.wgsl', 'demo/compare.wgsl'],
    tests: ['gpu.test.ts', 'integrator.test.ts', 'reference.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Robust Monte Carlo Methods for Light Transport Simulation',
      authors: ['Eric Veach'],
      year: 1997,
      url: 'https://graphics.stanford.edu/papers/veach_thesis/',
    },
  ],
  derivation: {
    equations: [
      'pLight = distance² / (count * area * abs(dot(normal, direction))). One sample per strategy: w = p²/(p²+q²).',
      'Throughput *= f cos(theta) / pBSDF. From scatter three, survive with p = clamp(max(throughput),0.05,0.95) and divide by p.',
      'mean += (sample - mean)/(index + 1).',
    ],
  },
  licence: 'MIT',
  provenance:
    'Original implementation from the transport equations and registry scattering and intersection functions.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-12',
    patents: [
      {
        searched: 'Not searched separately in roadmap screening',
        result: '1995 and 1997 publications older than twenty years.',
      },
    ],
    copied: [],
  },
  frameMs: null,
  thumb: { warmupFrames: 16 },
} as const satisfies PrimitiveItemMeta;
