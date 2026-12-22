export const meta = {
  kind: 'example',
  apiOrder: 17,
  slug: "clipping",
  title: "Clipping",
  description:
    "A single signed-distance test slices an animated icosphere, while a fitted disk reveals the moving cross-section.",
  tags: ["clipping", "3d", "shader"],
  capabilities: ["webgpu", "continuous-rendering", "responsive-canvas", "pointer-orbit"],
  thumb: { time: 2.4 },
  files: ["index.tsx", "renderer.ts", "camera.ts", "orbit-controls.ts", "scene.ts", "clipped.wgsl"],
} as const;
