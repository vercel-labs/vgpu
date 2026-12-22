# Spiral Galaxy

A few thousand coloured stars gather from a scattered sky into five spiral strokes that form a "6", then keep flowing along them, with bloom, a lens flare and a smudged-glass haze. It shows a particle system that lives entirely on the GPU: a compute pass moves the stars, and an instanced draw reads the same buffer to draw them.

## Run
```sh
npx vgpu registry pull example:spiral-galaxy --out ./spiral-galaxy
```

Live page: `/examples/spiral-galaxy`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas; arrow keys | Rotates the field; on release it springs back |
| Hover with a mouse | Pushes nearby stars away (Hover repel) |
| Replay intro | Scatters the stars and gathers them again |
| Lens flare, Dirty glass, Hover repel | Turn each effect on or off |

## How it works
- At start, `field.ts` samples the strokes and seeds every star, and `dirt.wgsl` bakes a 256 x 192 lens-dirt texture once (`pipeline.ts`).
- Each frame, `simulate.wgsl` (compute, one thread per star) moves each star along its stroke, applies the intro, the rotation and the repel, and writes its screen position.
- `stars.wgsl` expands each star into a quad and adds it into an HDR target.
- `bright.wgsl` keeps the glow at half resolution, then four `blur.wgsl` passes make a near and a far bloom.
- `composite.wgsl` adds the bloom, a lens flare from the brightest stars, the dirt, then tone maps to the canvas.

## Keep in mind
- `stars.wgsl` reads the star buffer in the vertex stage, so the device needs `maxStorageBuffersInVertexStage` of at least 1.
- The lens flare reads star positions the compute pass wrote, so nothing goes back to the CPU.
- With reduced motion on, the stars do not flow and hover repel stays off. The canvas renders at the device pixel ratio clamped to 1 to 1.6; the panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/spiral-galaxy
```
