export const meta = {
  kind: 'example',
  apiOrder: 13,
  slug: "raymarched-fractal",
  title: "Raymarched fractal",
  description:
    "A raymarched Sierpiński tetrahedron emerges from pure black under directional light and restrained HDR bloom, with drag-only orbit controls.",
  tags: ["raymarching", "raymarch", "fractal", "sierpinski", "hdr", "bloom"],
  capabilities: [
    "webgpu",
    "demand-rendering",
    "pointer-orbit",
    "multi-pass",
    "responsive-canvas",
  ],
  thumb: { warmupFrames: 1 },
  files: [
    "index.tsx",
    "renderer.ts",
    "pipeline.ts",
    "pointer-input.ts",
    "lifecycle.ts",
    "fractal.wgsl",
    "bright-pass.wgsl",
    "blur.wgsl",
    "composite.wgsl",
  ],
} as const;
