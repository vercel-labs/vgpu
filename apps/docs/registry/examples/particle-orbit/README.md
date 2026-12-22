# Particle Orbit

A dark haze where four coloured orbs circle a central light with trails, while 1,024 specks of dust drift toward the brightest areas, under bloom and a CRT-style finish. It shows `typegpu` and vgpu sharing one GPU device: a `typegpu` compute shader moves the dust, and vgpu draws the same buffer without copying it.

## Run
```sh
npx vgpu registry pull example:particle-orbit --out ./particle-orbit
```

Live page: `/examples/particle-orbit`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the pointer over the canvas | Shifts the view slightly for a parallax effect; it recentres when the pointer leaves |

## How it works
- At start, vgpu creates the device, `dust.ts` creates the particle buffer on it with `typegpu`, and `renderer.ts` wraps that buffer with `wrapBuffer` for vgpu.
- Each frame, `dust.ts` runs a compute pass that moves every speck up the brightness of the light field.
- A render bundle, recorded once, draws `nebula.wgsl` and the dust (`stars.wgsl`, one instance per speck) into a multisampled scene target, single-sampled in compatibility mode (`pipeline.ts`).
- `radiance.ts` computes the light field from that scene: emitters (`rc-emitter.wgsl`), a jump-flood distance field, radiance cascades, then `rc-resolve.wgsl`.
- `atmosphere.wgsl` and `trails.wgsl` compose the glow and the orbs, `bright.wgsl` and `blur.wgsl` add bloom, and `post.wgsl` applies the CRT finish.

## Keep in mind
- The dust is drawn from a storage buffer in the vertex stage, so the device needs `maxStorageBuffersInVertexStage` of at least 1, which the renderer requests.
- The dust reads the light field of the previous frame.
- The canvas renders at the device pixel ratio clamped to 1 to 1.6. There is no panel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/particle-orbit
```
