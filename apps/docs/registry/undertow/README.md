# Undertow

A vermilion octopus rolls its arms over a turquoise reef. Switch from ink to soft light to compare the same twisting arms and paired suckers.

## Run
Live page: `/examples/undertow` or `/preview/examples/undertow`.
The gallery download API does not yet offer `npx vgpu examples pull undertow --out ./undertow`.

## Controls
| Control | What it changes |
| --- | --- |
| Cel shading button or C | Switch between ink and soft light without moving the camera. |
| Tap, L or Enter | Switch between dual quaternion and linear skinning. |
| Drag or left/right arrows | Orbit the octopus. |
| Space | Pause or resume the six-second loop. |
| Home, then Z | Pause at the first pose, then frame the twisting arm. |
| Wheel or up/down arrows | Zoom in or out. |

## How it works
- `pose.ts` samples 42 joints from the embedded glTF and combines each with its inverse bind matrix.
- `undertow.wgsl` skins both light and camera views with the selected blend.
- `passes/reef.wgsl` shades wet skin, thin arms, rock, sand and sea ribbons under moving light.
- In cel mode, the reef shader bands light and transmission, shapes the glints and writes normals and depth for the ink pass. Filtered stripes draw the shafts.
- In soft mode, a fog volume scatters sunlight through the water; `passes/water.wgsl` adds shafts and suspended particles.

## Uses
`filtered-stripe-mask`, `banded-diffuse-ramp`, `depth-normal-edge-lines`, `view-dependent-tone-ramp`, `stylised-highlight-shapes`, `dual-quaternion-skinning`, `ggx-microfacet-brdf`, `thickness-translucency`, `pcss-shadows`, `improved-perlin-noise`, `sky-view-lut`, `froxel-volumetric-fog`.

## Keep in mind
- Tab to the canvas to use the keys. Reduced motion starts paused.
- Linear blending pinches the twisting arm; the pose and camera do not change when you switch.
- Add `?measure` to the preview to read settled frame times in the canvas `data-measure` attribute.

## Check
```sh
pnpm exec vitest run apps/docs/registry/undertow
```
