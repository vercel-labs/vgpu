# Night street

Turn toward the noodle kiosk and watch its reflection break up on the wet road. Compare the cables overhead and the spokes of the bicycle at two render resolutions.

## Run
```sh
npx vgpu examples pull night-street --out ./night-street
```
Live page: `/preview/examples/night-street`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Anti-aliasing | None, Luma, Morphological or Temporal (default) |
| Half resolution | Render half as wide and high, then reconstruct the image |
| Drag, arrow keys, Yaw, Pitch | Look around the street |
| Sidestep, Zoom | Move sideways or change the field of view |

## How it works
- `geometry.ts` packs the static glTF into one indexed street mesh.
- `passes/street.wgsl` draws the mirrored street and then the street itself, with mist and broken reflections.
- `passes/depth.wgsl` extracts camera distance for the lens; `night-street.ts` adds bloom.
- `passes/grade.wgsl` rolls off highlights before the selected filter runs in `night-street.ts`.
- `passes/display.wgsl` presents unfiltered or temporal colour; the spatial filters write directly, before optional enlargement.

## Uses
`ggx-microfacet-brdf`, `sky-view-lut`, `froxel-volumetric-fog`, `bokeh-gather-dof`, `pyramid-bloom`, `luma-edge-aa`, `subpixel-morphological-aa`, `temporal-reprojection-aa`, `edge-adaptive-upscale`.

## Keep in mind
- Stop moving to let Temporal settle; camera changes discard history.
- The road reflects a flat mirror and the props use fixed contact shadows, not shadow maps.
- The filters cannot restore a wire that every sample misses.

## Check
```sh
pnpm exec vitest run apps/docs/registry/night-street
```
