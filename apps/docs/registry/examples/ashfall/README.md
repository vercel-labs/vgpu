# Ashfall

An ash column rises from a volcano at dawn and leans with the wind.
Watch each roll shade the one behind it, and the whole column darken the slope below.

## Run

Open `/examples/ashfall` or `/preview/examples/ashfall` for the full canvas.
Pull: `npx vgpu registry pull example:ashfall --out ./ashfall`.

## Controls

| Control | What it changes |
| --- | --- |
| Drag or arrow keys | Move the camera round the mountain and up. |
| Wind | How far the column leans. |
| Detail | Size of the simulation's cells and of the plume's picture. |
| Pause | Hold the present frame. Reduced motion starts paused. |

## How it works

- `terrain.ts` starts from a bare cone, and 420 steps of `virtual-pipe-erosion` cut its gullies.
- `scene.ts` runs the same solver as `campfire`, in cells 16 metres wide instead of 12 millimetres.
- `passes/plume.wgsl` adds rolls too small for the grid: noise that rides the flow for seven seconds, then hands over to a second copy.
- `passes/ground.wgsl` looks towards the sun past the land, then through the ash.
- `passes/sky.wgsl` draws the dawn, and valley mist lies under everything lower than 330 metres.

## Uses

`fire-smoke-solver`, `volume-lighting`, `volume-segment`, `blackbody-color`, `virtual-pipe-erosion`, `perlin-worley-cloud-noise`, `sky-view-lut`, `aerial-perspective-volume`, `ray-primitive-intersections`, `pyramid-bloom`, `filmic-tone-curves`, `simplex-noise`, `pcg-hash`.

## Keep in mind

The eruption runs at five times real speed. Changing Detail starts it again. The first frame carves the mountain, so it takes longer than the rest.

## Check

```sh
pnpm registry:check ashfall
```
