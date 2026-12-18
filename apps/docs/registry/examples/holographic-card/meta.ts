export const meta = {
  kind: 'example',
  apiOrder: 1,
  slug: 'holographic-card',
  title: 'Holographic Card',
  description: 'A minimal graphite card with Geist typography and an equilateral triangle outline. Approach to reveal wavy foil engravings and a triangular fractal, with sweeping pearlescent light and fine diffraction detail.',
  tags: ['holographic', 'iridescence', 'card', 'fractal', 'shader'],
  capabilities: ['webgpu', 'fragment-shader', 'pointer-input', 'continuous-rendering', 'responsive-canvas'],
  files: ['index.tsx', 'renderer.ts', 'scene.ts', 'lettering.ts', 'shader.wgsl'],
} as const;
