export const meta = {
  kind: 'example',
  apiOrder: 26,
  slug: "tsl-exports",
  title: "Three.js WGSL modules",
  description:
    "Turn one exported WGSL function into a callable Three.js TSL node and use it on a physical material.",
  tags: ["three", "3d", "shader", "rendering"],
  guide: "/docs/guides/threejs",
  capabilities: ["webgpu", "continuous-rendering", "responsive-canvas", "pointer-orbit"],
  thumb: { time: 2.4 },
  files: ["index.tsx", "renderer.ts", "surface.wgsl"],
} as const;
