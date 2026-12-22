# Campfire

Flames climb between leaning logs in a forest clearing at night.
The simulated fire is the only lamp: watch the shadows of the stones and the glow on the smoke move with it.

## Run

Open `/examples/campfire` or `/preview/examples/campfire` for the full canvas. Pull: `npx vgpu registry pull example:campfire --out ./campfire`.

## Controls

| Control | What it changes |
| --- | --- |
| Drag or arrow keys | Look around the fire. |
| Scroll | Move closer or further away. |
| Fuel | From embers to a blaze. |
| Detail | Size of the simulation's cells and of the fire's picture. |
| Pause | Hold the present frame. Reduced motion starts paused. |

## How it works

- `scene.ts` marks the logs and stones as solid with `passes/solid.wgsl`, so the flames have to go round them.
- `passes/medium.wgsl` turns temperature and soot into light, and `volume-lighting` gathers it into one soft lamp.
- `passes/shade.wgsl` keeps the lamp's shadows on the ground by bearing and distance, since they all fan out from the fire.
- `passes/sparks.wgsl` lets embers ride the gas's own speed. `passes/sparks-draw.wgsl` draws the streak each leaves.
- `passes/volume.wgsl` marches the flames and smoke in front of the scene.

## Uses

`fire-smoke-solver`, `volume-lighting`, `volume-segment`, `blackbody-color`, `ray-primitive-intersections`, `bokeh-gather-dof`, `pyramid-bloom`, `filmic-tone-curves`, `luma-edge-aa`, `ggx-microfacet-brdf`, `cellular-noise`, `simplex-noise`, `pcg-hash`.

## Keep in mind

`flame.wgsl` draws the flames dimmer than the light they cast, as a photographer would have to. The model is rebuilt with `demo/model.py` in Blender 5.2.

## Check

```sh
pnpm registry:check campfire
```
