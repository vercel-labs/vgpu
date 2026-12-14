# Night street

Turn toward the noodle kiosk and watch its reflection break up on the wet road. Compare the cables overhead and the spokes of the bicycle at two render resolutions.

## Run
Live page: `/examples/night-street`.
`npx vgpu examples pull` serves the gallery examples only; it does not serve registry examples yet.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Anti-aliasing | None, Luma, Morphological or Temporal (default) |
| Half resolution | Render half as wide and high, then reconstruct the image |
| Drag, arrow keys, Yaw, Pitch | Look around the street |
| Soft shadows | Toggle the two main lamp shadows |
| Sidestep, Zoom | Move sideways or change the field of view |

## How it works
- `geometry.ts` packs the static glTF into one indexed street mesh.
- `passes/lamp.wgsl` records caster distances for the two main lamps.
- `passes/street.wgsl` draws the mirrored street and then the street itself, with mist and broken reflections.
- `passes/depth.wgsl` extracts camera distance for the lens; `night-street.ts` adds bloom.
- `passes/grade.wgsl` rolls off highlights before the selected filter runs in `night-street.ts`.
- `passes/display.wgsl` presents unfiltered or temporal colour; the spatial filters write directly, before optional enlargement.

## Uses
`pcss-shadows`, `ggx-microfacet-brdf`, `sky-view-lut`, `froxel-volumetric-fog`, `bokeh-gather-dof`, `pyramid-bloom`, `luma-edge-aa`, `subpixel-morphological-aa`, `temporal-reprojection-aa`, `edge-adaptive-upscale`.

## Keep in mind
- Temporal uses Luma while the view changes. At rest it averages eight jittered linear samples, replacing one per frame so the road keeps moving. This costs seven extra colour targets (about 49 MiB at 720p) beyond the graded image.
- The two main lamps use local parallel shadow projections, not omnidirectional maps.
- Choose an AA mode before half resolution; None deliberately shows what happens without prefiltering.

## Check
```sh
pnpm exec vitest run apps/docs/registry/night-street
```
