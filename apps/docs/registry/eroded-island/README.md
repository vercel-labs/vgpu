# Eroded island

Fly from a sandy shelf towards a volcanic ridge and follow the river back to the sea. Turn on the rain to keep cutting into the hillside.

## Run
```sh
npx vgpu examples pull eroded-island --out ./eroded-island
```
Live page: `/preview/examples/eroded-island`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Fly | Orbit the ridge automatically |
| Drag, Orbit, Look down | Turn around the coast and tilt the view |
| Orbit radius, Altitude | Move towards the shore or climb |
| Rain | Continue the simulation with water added across the island |

## How it works
- `terrain.ts` builds a volcanic ridge and a drainage basin, then `island.ts` runs water through it.
- `clouds.ts` feeds the two baked volumes into the cloud march.
- `passes/ground.wgsl` draws nested grids, shading the exposed ground and the moving sea.
- `passes/display.wgsl` combines the landscape with the sky.

## Uses
`geometry-clipmaps`, `virtual-pipe-erosion`, `cellular-noise`, `perlin-worley-cloud-noise`, `fft-ocean`, `microfacet-water`, `jacobian-foam`, `raymarched-cloud-layer`, `sky-view-lut`, `aerial-perspective-volume`.

## Keep in mind
- The bedrock limits visible cuts to five metres; the simulation itself has no bedrock.
- Rain changes the terrain; reload to start again.
- The first frame includes the cloud bake and erosion steps.
- Distances are metres; the scene scales one simulation cell to four metres.

## Check
```sh
pnpm exec vitest run apps/docs/registry/eroded-island
```
