import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'marching-cubes',
  title: 'Marching cubes',
  kind: 'primitive',
  category: 'geometry',
  description: 'Extract a triangle mesh from a sampled 3D field. createMarchingCubes compacts the vertices and writes indirect draw arguments without a CPU readback.',
  dependencies: ['vgpu'],
  uses: ['blelloch-scan'],
  thumb: { requiredLimits: { maxStorageBuffersInVertexStage: 1 } },
  files: {
    wgsl: 'marching-cubes.wgsl',
    passes: ['passes/classify.wgsl', 'passes/emit.wgsl'],
    typescript: 'marching-cubes.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/field.wgsl', 'demo/mesh.wgsl'],
    tests: ['gpu.test.ts', 'reference.ts'],
  },
  sources: [{
    title: 'Marching Cubes: A High Resolution 3D Surface Construction Algorithm',
    authors: ['William E. Lorensen', 'Harvey E. Cline'],
    year: 1987,
    venue: 'SIGGRAPH',
    doi: '10.1145/37401.37422',
    url: 'https://people.eecs.berkeley.edu/~jrs/meshpapers/LorensenCline.pdf',
    note: 'Section 4, Figures 3–4: triangle construction only, not the gradient shading step.',
  }],
  derivation: {
    equations: [
      'Corner bit x + 2y + 4z is set for density >= isoLevel. Samples and cells run x fastest, then y, then z.',
      'p = a + (b - a) (isoLevel - field[a]) / (field[b] - field[a]); one +1 corner among seven -1 at level zero cuts three incident edges halfway.',
      'firstVertex[i] = sum(count[j], j < i) by exclusive Blelloch scan; the last offset plus count gives the draw size.',
    ],
    note: 'Trace face contours around the less numerous side (on ties the side excluding corner 7), fan each loop and reverse complementary winding. The parallel scan replaces serial output placement.',
  },
  licence: 'MIT',
  provenance: 'Original TypeScript and WGSL from the 1987 paper. cases.ts derives all 256 rows from oriented faces and complements; no published case table or code copied.',
  screening: {
    verdict: 'clear', checked: '2026-12-15', copied: [],
    patents: [{
      searched: 'Lorensen and Cline marching cubes case table',
      result: 'US4710876A (General Electric), expired – lifetime, anticipated expiration 2005-06-05.',
      url: 'https://patents.google.com/patent/US4710876A/en',
    }],
  },
  frameMs: null as number | null,
} as const satisfies PrimitiveItemMeta;
