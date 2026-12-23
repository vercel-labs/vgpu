# Burning stag

A stag woven from driftwood burns on a wet beach at dusk.
Fire takes it from the hooves up, branch by branch, until only a black frame is left.

## Run

Open `/examples/burning-stag` or `/preview/examples/burning-stag` for the full canvas.
Pull: `npx vgpu registry pull example:burning-stag --out ./burning-stag`.

## Controls

| Control | What it changes |
| --- | --- |
| Click a branch | Hold a match to it. |
| Drag or arrow keys, scroll | Look around, move closer. |
| Light a fresh stag, Enter | Start again with whole wood. |
| Detail, Pause | Size of the simulation's cells; hold the frame. Reduced motion starts paused. |

## How it works

- `model.ts` wraps bark around 544 branch paths. `fire-spread` puts up to 21,000 points on them, each a small piece of wood that warms, catches and burns away.
- `passes/stag.wgsl` reads that state per vertex: it blackens the wood, makes it glow, and thins the branch as it is used up.
- `passes/beach.wgsl` draws sky, sea and sand. The wet sand mirrors a second picture, taken from under the ground at half size.
- `passes/fire.wgsl` marches the flames for both pictures.
- `passes/sparks.wgsl` throws sparks only from branches that are burning.

## Uses

`fire-spread`, `fire-smoke-solver`, `volume-lighting`, `volume-segment`, `blackbody-color`, `ray-primitive-intersections`, `pyramid-bloom`, `filmic-tone-curves`, `luma-edge-aa`, `cellular-noise`, `simplex-noise`, `pcg-hash`.

## Keep in mind

A burn lasts about 75 seconds. The model is rebuilt with `demo/model.py` in Blender 5.2.

## Check

```sh
pnpm registry:check burning-stag
```
