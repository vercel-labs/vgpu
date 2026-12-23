# Ashfall

An ash column leans over a volcano at dawn, each roll shading the one behind it.
The eruption is simulated once while the page loads, then played back as a loop without a seam.

## Run

Open `/examples/ashfall` or `/preview/examples/ashfall` for the full canvas. Pull: `npx vgpu registry pull example:ashfall --out ./ashfall`.

## Controls

| Control | What it changes |
| --- | --- |
| Drag or arrow keys | Move the camera round the mountain and up. |
| Wind | How far the column leans. Bakes the eruption again. |
| Detail | Size of the cells and of the plume's picture. Bakes again too. |
| Pause | Hold the present frame. Reduced motion starts paused. |

## How it works

- `terrain.ts` starts from a bare cone, and 420 steps of `virtual-pipe-erosion` cut its gullies.
- `scene.ts` simulates 172 seconds of eruption with the solver `campfire` uses, as fast as the machine can, then lets the simulation go.
- `passes/pack.wgsl` keeps four numbers per cell: ash, sunlight that gets through, open sky and heat. `volume-loop` files 40 such frames, about 100 MB.
- Its last 22 takes are laid over the first, starting at the vent and moving up with the ash, so the seam never crosses the column.
- `passes/flow.wgsl` averages how the ash moves. Playback uses it to glide between frames two seconds apart.
- `passes/plume.wgsl` adds rolls too small for the recording: noise that rides the flow and repeats with the loop. The mountain's shadows are baked too.

## Uses

`volume-loop`, `fire-smoke-solver`, `volume-lighting`, `volume-segment`, `blackbody-color`, `virtual-pipe-erosion`, `perlin-worley-cloud-noise`, `sky-view-lut`, `aerial-perspective-volume`, `ray-primitive-intersections`, `pyramid-bloom`, `filmic-tone-curves`, `simplex-noise`, `pcg-hash`.

## Keep in mind

The loop lasts 80 seconds of eruption, shown at four times real speed.

## Check

```sh
pnpm registry:check ashfall
```
