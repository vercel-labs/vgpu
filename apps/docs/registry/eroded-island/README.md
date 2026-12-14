# Eroded island

Fly from a sandy shelf towards a volcanic ridge and follow the river back to the sea. Turn on the rain to keep cutting into the hillside.

## Run
Live page: `/examples/eroded-island`.
`npx vgpu examples pull` serves the gallery examples only; it does not serve registry examples yet.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Fly | Orbit the ridge automatically |
| Drag, Orbit, Look down | Turn around the coast and tilt the view |
| Orbit radius, Altitude | Move towards the shore or climb |
| Rain | Continue the simulation with water added across the island |

## How it works
- `terrain.ts` seeds only dry volcanic ridges and a shelf, not river paths or springs.
- `island.ts` runs 640 uniform rain steps of 0.025 s; flow carves channels and deposits sediment.
- `clouds.ts` uses the same volumes for the sky and the shadows cast on the terrain.
- `passes/ground.wgsl` shades the simulated bed by slope, flow, water depth and net deposition.
- `passes/display.wgsl` combines the landscape with the sky.

## Uses
`improved-perlin-noise`, `geometry-clipmaps`, `virtual-pipe-erosion`, `cellular-noise`, `perlin-worley-cloud-noise`, `fft-ocean`, `shoreline-mask`, `microfacet-water`, `jacobian-foam`, `raymarched-cloud-layer`, `sky-view-lut`, `aerial-perspective-volume`.

## Keep in mind
- There is no bedrock clamp; the wet banks and depth-filtered breakers are shading, not a second water simulation.
- Rain changes the terrain; reload to start again.
- The first frame includes the cloud bake and erosion steps.
- Distances are metres; the scene scales one simulation cell to 6.4 metres.

## Check
```sh
pnpm exec vitest run apps/docs/registry/eroded-island
```
