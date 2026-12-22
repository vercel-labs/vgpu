# mis-path-tracer
Trace one camera sample per frame and combine light and surface samples using [Veach (1997)](https://graphics.stanford.edu/papers/veach_thesis/). On four plates at 16 proposals per vertex, luminance variance was 0.034 light (16 spp), 0.232 BSDF (16), 0.023 both (8 pairs).
## Use
For custom storage, copy `trace` from [sah-bvh](../sah-bvh) into your entry. The [trace pass](passes/trace.wgsl) supplies this loop for packed buffers:
```wgsl
var s = misPathTracerStart(primary, seed, index, options);
while (!s.done) {
  let hit = trace(s.ray, false);
  s = misPathTracerStep(s, hit);
  if (s.done) { break; }
  var light: SahBvhTriangle;
  var emission: vec3f;
  if (s.lightId != 0xffffffffu) {
    light = triangles[s.lightId];
    emission = materials[s.lightId].emission;
  }
  s = misPathTracerShade(s, triangles[hit.id], materials[hit.id], light, emission);
  if (s.shadow) { s = misPathTracerStep(s, trace(s.ray, true)); }
}
```
```ts
const tr = await createMisPathTracer(gpu, { size: [1280,720], nodes, order, triangles, materials, lights: 2 });
frame(gpu, f => tr.encode(f)); // display tr.output with demo/display.wgsl
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| eye, look, fov | [0,0,4], [0,0,0], 45 | Position, target and vertical degrees (1–175), Y up. |
| bounces, roulette | 5, true | Stop after 1–16 scatters; randomly shorten paths from scatter three. |
| mode, seed | both, 0 | `light`, `bsdf` or `both`, and a u32 key for scrambling sample values. |
## Resize and cleanup
`tr.resize([width,height])` replaces `tr.output`; rebind it. Call `tr.dispose()` when done.
## Keep in mind
- Upload `packSahBvhTriangles` (48 bytes/triangle) and `misMaterialRecord(colour, roughness, a, b, c, emission)` (80 bytes with three normals) in original order; see [plates](demo/plates.ts).
- Put two-sided emitters first: `lights` is fixed at creation; each triangle is equally likely regardless of area.
- Roughness 0 is diffuse, 0.05–1 is single-scatter metal; near normal incidence a white metal loses about 1%, 18% and two thirds at 0.3, 0.6 and 1. See `multiscatter-energy-compensation` for the remedy.
- Encode once per submitted frame; call `reset()` after editing buffers or cancelling a frame.
- Output is linear `vec4f`; the two compute passes use 32 bytes per pixel plus your scene.
## Check
`pnpm exec vitest run apps/docs/registry/mis-path-tracer`
