export const meta = {
  kind: 'example',
  apiOrder: 3,
  slug: 'anti-aliasing',
  title: 'Anti-Aliasing',
  description:
    'One high-contrast scene through Off, MSAA 4×, SSAA 2×, and FXAA — pick a mode and watch the edges.',
  tags: ['anti-aliasing', 'msaa', 'ssaa', 'fxaa'],
  capabilities: [
    'webgpu',
    'render-targets',
    'select-control',
    'multi-pass',
    'responsive-canvas',
  ],
  thumb: { warmupFrames: 60, dt: 1 / 60, time: 1.2 },
  files: ['index.tsx', 'renderer.ts', 'scene.ts', 'scene.wgsl', 'resolve.wgsl', 'fxaa.wgsl'],
} as const;
