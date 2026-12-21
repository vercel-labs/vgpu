import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'brushed-grain',
  title: 'Brushed grain',
  kind: 'primitive',
  category: 'shading',
  description:
    'Create brushed metal with straight or concentric marks. Use object width to set the grain scale and feed one sample into normal and roughness.',
  dependencies: [],
  uses: ['simplex-noise'],
  files: {
    wgsl: 'brushed-grain.wgsl',
    typescript: 'brushed-grain.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/study.wgsl'],
    tests: ['gpu.test.ts', 'probe.wgsl'],
  },
  sources: [],
  derivation: {
    extractedFrom: 'apps/docs/registry/examples/liquid-metal-foundry',
    equations: [
      'Default: frequency = (192,192,6) / width, in local units.',
      'Straight: t = unit(along), b = (-t.y,t.x), q = (dot(p.xy,b), p.z, dot(p.xy,t)).',
      'Circular: r = length(p.xy), b = p.xy * frequency.x / max(1,r * frequency.x), q = (r,p.z,p.y).',
      'g = simplexNoise3Gradient(q * frequency, seed); result = (b * g.x, g.y, g.w).',
    ],
    note: 'Original coordinate mapping. Slopes are in noise units, not the full spatial derivative. Breakup varies the marks without an extra along-stroke bump.',
  },
  licence: 'MIT',
  provenance:
    'Original projection of the registry simplex gradient, generalized from the circular finish of Liquid metal foundry. No external code or assets.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-15',
    copied: [],
    patents: [
      {
        searched: 'Circular scratch shader',
        result:
          'US8854392B2 weights multiple oriented texture planes by highlight direction. This samples one scalar field without textures or lighting inputs.',
        url: 'https://patents.google.com/patent/US8854392',
      },
      {
        searched: 'Procedural directional texture generation',
        result:
          'US20130121608A1 describes stroke-driven orientation maps and light synthesis. No strokes, maps or lighting in this sampler.',
        url: 'https://patents.justia.com/patent/20130121608',
      },
    ],
  },
  // Apple M5 Max, 2026-12-15: median wall ms for the 1280×720 demo, 10 warmups then 120 settled frames.
  frameMs: 0.43,
} as const satisfies PrimitiveItemMeta;
