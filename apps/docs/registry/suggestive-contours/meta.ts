import type { PrimitiveItemMeta } from '../../lib/item-meta';
export const meta = {
  slug: 'suggestive-contours',
  title: 'Suggestive contours',
  kind: 'primitive',
  category: 'geometry',
  description:
    'Draw lines inside a silhouette where a fold almost turns away. Fit curvature on a triangle mesh once, then test each view in WGSL.',
  dependencies: [],
  uses: [],
  files: {
    wgsl: 'suggestive-contours.wgsl',
    typescript: 'suggestive-contours.ts',
    page: ['page.tsx', 'demo/picture.ts', 'demo/ring.wgsl'],
    demo: ['demo/render.ts'],
    tests: ['mesh.test.ts', 'gpu.test.ts', 'probe.wgsl'],
  },
  sources: [
    {
      title: 'Suggestive Contours for Conveying Shape',
      authors: ['Doug DeCarlo', 'Adam Finkelstein', 'Szymon Rusinkiewicz', 'Anthony Santella'],
      year: 2003,
      url: 'https://gfx.cs.princeton.edu/pubs/DeCarlo_2003_SCF/DeCarlo2003.pdf',
    },
    {
      title: 'Estimating Curvatures and Their Derivatives on Triangle Meshes',
      authors: ['Szymon Rusinkiewicz'],
      year: 2004,
      url: 'https://gfx.cs.princeton.edu/pubs/Rusinkiewicz_2004_ECA/curvpaper.pdf',
    },
    {
      title: 'Interactive Rendering of Suggestive Contours with Temporal Coherence',
      authors: ['Doug DeCarlo', 'Adam Finkelstein', 'Szymon Rusinkiewicz'],
      year: 2004,
      url: 'https://gfx.cs.princeton.edu/pubs/DeCarlo_2004_IRO/npar04sug.pdf',
    },
  ],
  derivation: {
    equations: [
      'Fit II e ≈ Δn and C e ≈ ΔII on face edges; rotate to vertex frames and average by mixed area. Convex positive, k1 ≥ k2.',
      'For unit projected eye direction w=(x,y), κr=k1 x²+k2 y². Keep its front-facing zero crossings.',
      'D = C(w,w,w) − 2 ((k1−k2)xy)² cot θ; the correction equals 2 k1 k2 cot θ at κr=0. Require D sin²θ > max(0, threshold).',
      'For k=(1,−1), C=0 and view=u+v+√2 n, κr=0 but D=−2: reject.',
    ],
    note: 'The 2004 split replaces the 2003 per-view gradient: precompute C and evaluate the moving view direction in the shader. No temporal stroke tracking.',
  },
  licence: 'MIT',
  provenance: 'Independent implementation from the three papers. No code or data from rtsc or trimesh2.',
  screening: {
    verdict: 'clear',
    checked: '2026-12-13',
    patents: [
      {
        searched:
          'Suggestive contours; DeCarlo, Finkelstein, Rusinkiewicz, Santella, Rutgers, Princeton; apparent ridges, Judd, Durand, Adelson, MIT',
        result: 'None found in roadmap screening. Published 2003.',
      },
    ],
    copied: [],
  },
  // Apple M5 Max, Metal, 2026-12-16: 1280×720 demo, 10 warmups, median of 120 settled frames, excludes CPU mesh fit.
  frameMs: 0.46,
} as const satisfies PrimitiveItemMeta;
