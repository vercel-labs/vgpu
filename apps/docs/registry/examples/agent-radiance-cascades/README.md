# Agent Radiance Cascades

Ten dots in a 1 + 2 + 3 + 4 triangle light up in a loading wave and cast soft light and shadows on each other. It shows 2D global illumination with radiance cascades: light gathered by probes at several spacings, from coarse and far to fine and near, then merged.

## Run
```sh
npx vgpu registry pull example:agent-radiance-cascades --out ./agent-radiance-cascades
```

Live page: `/examples/agent-radiance-cascades`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Animation | The loading wave: center-out, orbiting edge, or edges then center |
| Quality | Rays per probe (4, 9 or 16), lighting and output resolution; Recording also runs at 30 fps instead of 24 |
| View | The final image, or one stage: emitter mask, jump-flood seeds, distance field, or one cascade's atlas |
| Paused | Stops the animation |

## How it works
Each lighting update runs these render passes in order (`simulation.ts` `buildChain`), then `present.wgsl` draws the chosen view every frame.
- `agent-dots.wgsl` draws the dots into an HDR mask. Each dot both emits light and blocks it.
- `jfa-init.wgsl` seeds a jump flood (a fast way to find the nearest dot for every pixel), and `jfa-pass.wgsl` runs once per jump size.
- `sdf-finalize.wgsl` turns the seeds into a distance field: how far each pixel is from the nearest dot.
- `radiance-cascade.wgsl` runs once per cascade, coarsest first. Each traces rays through the distance field (`sdf-sample.wgsl`) and merges the level above it.
- `present.wgsl` reads cascade 0, adds a little ambient light, tone maps, and writes the canvas.

## Keep in mind
- The lighting resolution is capped at 640, 800 or 900 px on the long edge by quality; the canvas at 1920, 2560 or 3840 px.
- There are 5 or 6 cascades, depending on the lighting size. The View menu lists only the ones that exist.
- The lighting chain runs at 24 fps (30 in Recording), not every frame, and stops while the tab is hidden.
- Needs `rgba16float` and `rgba32float` render targets. The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/agent-radiance-cascades
```
