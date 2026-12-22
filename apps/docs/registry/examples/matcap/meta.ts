export const meta = {
  kind: 'example',
  apiOrder: 18,
  slug: "matcap",
  title: "Matcap Shading",
  description:
    "A lighting rig baked once into a sphere-shaped lookup texture, then replayed as a single texture fetch per pixel on a spinning relief-mapped sphere.",
  tags: ["matcap", "lighting", "shader", "3d"],
  capabilities: [
    "webgpu",
    "textures",
    "offscreen-rendering",
    "continuous-rendering",
    "responsive-canvas",
    "pointer-orbit",
  ],
  thumb: { time: 3.1 },
  files: ["index.tsx", "renderer.ts", "camera.ts", "orbit-controls.ts", "scene.ts", "bake-matcap.wgsl", "matcap.wgsl"],
} as const;
