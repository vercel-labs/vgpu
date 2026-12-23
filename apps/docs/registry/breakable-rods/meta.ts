import type { PrimitiveItemMeta } from '../../lib/item-meta';

export const meta = {
  slug: 'breakable-rods',
  title: 'Breakable rods',
  category: 'simulation',
  kind: 'primitive',
  description: 'Branches, poles or struts tied together where they touch. The whole stands still until you weaken it; then whatever is cut off from the ground snaps, falls and piles up.',
  dependencies: ['vgpu'],
  uses: ['pcg-hash'],
  files: {
    wgsl: 'breakable-rods.wgsl',
    typescript: 'breakable-rods.ts',
    passes: ['passes/restore.wgsl', 'passes/hold.wgsl', 'passes/fall.wgsl', 'passes/show.wgsl'],
    page: ['page.tsx', 'demo/view.ts', 'demo/tower.ts', 'demo/shared.wgsl', 'demo/bamboo.wgsl', 'demo/cast.wgsl', 'demo/ground.wgsl', 'demo/show.wgsl'],
    tests: ['gpu.test.ts'],
  },
  thumb: { warmupFrames: 256 },
  sources: [
    { title: 'A Discrete Numerical Model for Granular Assemblies', authors: ['P. A. Cundall', 'O. D. L. Strack'], year: 1979, venue: 'Géotechnique 29(1)', doi: '10.1680/geot.1979.29.1.47', term: 'contacts as springs with dampers, and friction limited by how hard they press' },
    { title: 'Real-Time Rigid Body Simulation on GPUs', authors: ['Takahiro Harada'], year: 2007, venue: 'GPU Gems 3, chapter 29', url: 'https://developer.nvidia.com/gpugems/gpugems3/part-v-physics-simulation/chapter-29-real-time-rigid-body-simulation-gpus', term: 'rigid bodies made of points whose contact forces add up' },
    { title: 'Real-Time Concurrent Linked List Construction on the GPU', authors: ['Jason C. Yang', 'Justin Hensley', 'Holger Grün', 'Nicolas Thibieroz'], year: 2010, venue: 'Computer Graphics Forum 29(4)', doi: '10.1111/j.1467-8659.2010.01725.x', term: 'the chains that find what is near a point' },
  ],
  derivation: {
    equations: [
      'steps_i ← 1 + min_j steps_j over whole joints and ties, 0 at a foot; it falls at steps ≥ 2 highest + 64',
      'or where |xz_i − xz_foot| > overhang (0.4 + 0.6 strength_i)',
      'f_i = g + Σ_ties + Σ_contacts + ground, each a spring k (l − l₀) with a damper; friction ≤ grip · press',
      'for every unbroken piece: v̇ = Σ f / m, ω̇ = I⁻¹ (Σ r × f − ω × I ω), I = Σ (|r|² − r rᵀ + spacing² / 4)',
      'bending at a joint: |Σ_{below} (x_j − x_joint) × (f_j − a_j)|, a_j the acceleration of point j',
      'a joint breaks at strength ≤ 0, or where it bends more than 9.81 span² / (2 spacing) · (0.2 + 0.8 strength)',
    ],
    note: 'By hand: a beam reaches out from a post with overhang 0.82 m. At strength 0.05 it holds to 0.82 · 0.43 = 0.353 m, so with points every 0.05 m the last one standing is at 0.35 m.',
  },
  licence: 'MIT',
  provenance: 'Original code, written from the sources listed above.',
  frameMs: 0.8, // 5933 points, all falling. 0.5 while they stand. Apple M5 Max, 2026-12-23.
} as const satisfies PrimitiveItemMeta;
