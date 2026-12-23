# Translucent statues

Old statues in jade, wax, skin or marble, lit from behind so that thin parts glow: in real time, or path traced.

## Run

Open `/examples/translucent-statues` or `/preview/examples/translucent-statues` for the full canvas. Pull: `npx vgpu registry pull example:translucent-statues --out ./translucent-statues`.

## Controls

| Control | What it changes |
| --- | --- |
| Drag, arrow keys, scroll | Walk around the statue and move closer. Hold Shift and drag to move the key light. |
| Render | Real time, path traced, or both side by side. |
| Model, Material | The statue and what it is made of. |
| Color, Radius, Scale, Anisotropy | How light travels inside. A preview follows as you drag. |
| Weight, Samples | Blend with plain matte paint; quality of the bake. |
| Coat, Lights | The gloss on top, and the lamps around the statue. |

## How it works

- `demo/prepare.worker.ts` loads and prepares a statue while the page keeps running.
- `scene.ts` bakes the statue with `baked-subsurface`, on a coarse mesh, and draws the fine one.
- `passes/light.wgsl` keeps the lamps' light and the bounces at the vertices and on a grid over the floor.
- `passes/solid.wgsl` adds the coat: exact highlights of the square lamps, and reflections of floor and statue.
- `passes/trace.wgsl` is the reference: `mis-path-tracer`, entering the statue with `random-walk-subsurface`.

## Uses

`baked-subsurface`, `random-walk-subsurface`, `mis-path-tracer`, `sah-bvh`, `ray-primitive-intersections`, `ltc-area-lights`, `ggx-microfacet-brdf`, `owen-scrambled-sobol`, `pcg-hash`.

## Keep in mind

Scans by Oliver Laric, [Three D Scans](https://threedscans.com): [eagle](https://threedscans.com/saint-louis-art-museum/striding-eagle/), [serpent](https://threedscans.com/uncategorized/glycon/), [goat](https://threedscans.com/fondazione-torlonia/statue-of-resting-goat/). He [claims no copyright on them](https://www.blendernation.com/2016/05/09/free-high-resolution-3d-scans-download/). `demo/model.py` packs them.

## Check

```sh
pnpm registry:check translucent-statues
```
