# Golden-hour valley

The camera glides between mountain spurs as the sun lights the mist through gaps in the hills. Switch skies to compare their colour and the light they cast into the shadows.

## Run
```sh
npx vgpu examples pull golden-hour-valley --out ./golden-hour-valley
```
Live page: `/examples/golden-hour-valley` once the gallery routes are integrated.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Travel | Move back and forth along the valley |
| Drag | Pause travel and turn the camera |
| Wheel or Zoom | Narrow or widen the field of view |
| Sky | Compare the Hosek-Wilkie formula with a sky lookup table (Sky LUT) |
| Fog density | Change extinction per metre at the valley floor |
| Reset view | Restore the starting view, sky and fog |

## How it works
- `terrain.ts` builds a grid that widens into the distance. `passes/shadow.wgsl` draws it once from the sun after the sky tables are ready.
- `passes/probe.wgsl` paints the chosen sky for diffuse light when the selection changes.
- `golden-hour-valley.ts` fills the air volume, then lights and accumulates the ground fog with shadows.
- `passes/ridges.wgsl` records surface normals and distance along each camera ray.
- `passes/atmosphere.wgsl` shades the slopes, adds haze and fog, then compresses the highlights.

## Uses
`simplex-noise`, `hosek-wilkie-sky`, `sky-view-lut`, `sh-irradiance`, `aerial-perspective-volume`, `froxel-volumetric-fog`, `filmic-tone-curves`.

## Keep in mind
Both skies use the same sunlight and air tables. The fog covers 4.5 km and its two floating-point grids use 81 MiB together. The camera stays at 415 m so the sky tables can stay fixed.

## Check
```sh
pnpm exec vitest run apps/docs/registry/golden-hour-valley
```
