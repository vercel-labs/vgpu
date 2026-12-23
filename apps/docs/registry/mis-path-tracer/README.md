# mis-path-tracer
Path trace scenes on the GPU, combining light and surface samples as in [Veach (1997)](https://graphics.stanford.edu/papers/veach_thesis/). There are three ways in: a ready view, a tracer for moving parts, and WGSL steps for your own loop.
## Use
A view with an orbit camera, softboxes and a display pass. See the [lamp](../examples/articulated-lamp), [record player](../examples/record-player) and [Ferris wheel](../examples/ferris-wheel):
```ts
const view = await createMisView(gpu, { meshes, parts, eye, aim, fov: 30 }, softboxes, [1280, 720]); // ./view
frame(gpu, f => view.encode(f, output, exposure));
view.tracer.setTransforms({ transforms: [{ instanceId: 0, world }] });
```
For your own camera and display, call `createMisInstancedPathTracer(gpu, { size, meshes, parts, motion: true })` from `./instances`. Bind the texture that `encodePreview(frame)` returns in the same frame. `query(frame, batch)` picks parts, `setEmission` dims lights. `./shapes` turns, bends and rounds parts in code, with texture coordinates.
For custom storage, copy the loop in the [trace pass](passes/trace.wgsl), or use `createMisPathTracer(gpu, { size, nodes, order, triangles, materials, lights })` with buffers from [sah-bvh](../sah-bvh) and `encode(frame)`.
## Options
| Of a part or tracer | What it changes |
| --- | --- |
| `color`, `roughness`, `metal`, `emission` | Linear RGB, 0.05–1, 0–1, and emitted radiance. |
| `maps: { color, finish, relief, tiling }` | Layers of `textures`: sRGB color; roughness in green, metal in blue; normals. Needs `uvs`. Make arrays with `createMisTextures`, then call `fillMisTextures`. |
| `brushed`, `grain: { size, slope }` | Stretch reflections across marks that run along u; add fine relief. |
| `environment: { map, intensity, rotation, background }` | Light from a 2:1 rgba16float panorama with `copy_src`. |
| `motion: { matte, glossy, relit, picture }` | Frames to average while things move: 32 for matte light, 6–32 for reflections by roughness, 12 while lights move, 8 for the picture. |
| `resolution`, `density` | Size of the moving picture per side: as a share of `size`, 1, or for a view in pixels per CSS pixel, 1. Costs grow with the square. |
| `bounces`, `indirectLimit` | 1–16 surfaces, 3 in a view; the brightest indirect light, 12. |
| `mode`, `seed`, `roulette`, `eye`, `look`, `fov` | `light`, `bsdf` or `both`; a random key; shorter dim paths; the camera. |
| `glow: { intensity, radius }` | View only: let bright lights spill over. |
## Resize and cleanup
`tracer.resize([width, height])` replaces `tracer.output`; rebind it. A view follows its output, and scales up where the device cannot trace that many pixels. Call `dispose()` when done.
## Keep in mind
- A moving picture averages light over frames, so it lags a little and is softer. Five to ten seconds after things stop, the exact one replaces it, at full size unless the display is larger than the device can trace.
- `output` is that plain average. `encodePreview` changes nothing in it, but `indirectLimit` does.
- Pass `{ relights: false }` to `setTransforms` when a move changes no light, like a record spinning in place.
- Up to four lights are all weighed at each point. More go through [light-tree](../light-tree), rebuilt when they move.
- Allow eight storage bindings. Images take 32 bytes per pixel. `motion` adds 188 per pixel of the moving picture and 8 per pixel of the resting one. A triangle takes 96 and a part 144.
- Encode once per submitted frame, and call `reset()` after a cut or a cancelled frame.
- In the static tracer put emitters first; roughness 0 is diffuse and anything else metal.
## Check
`pnpm exec vitest run apps/docs/registry/mis-path-tracer`
