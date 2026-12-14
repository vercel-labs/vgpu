# Undertow

A tangerine octopus rolls its arms over a sunlit reef. Follow the two rows of suckers to see how the skin twists.

## Run
Live page: `/examples/undertow` or `/preview/examples/undertow`.
The gallery download API does not yet offer `npx vgpu examples pull undertow --out ./undertow`.

## Controls
| Control | What it changes |
| --- | --- |
| Tap, L or Enter | Switch between dual quaternion and linear skinning. |
| Drag or left/right arrows | Orbit the octopus. |
| Space | Pause or resume the six-second loop. |
| Home, then Z | Pause at the first pose, then frame the twisting arm. |
| Wheel or up/down arrows | Zoom in or out. |

## How it works
- `pose.ts` samples 42 joints from the embedded glTF and combines each with its inverse bind matrix.
- `undertow.wgsl` skins both light and camera views with the selected blend.
- `passes/reef.wgsl` shades wet skin, thin arms, rock, sand and sea ribbons under moving light.
- A fog volume scatters sunlight through the water; `passes/water.wgsl` adds shafts and suspended particles.

## Uses
`dual-quaternion-skinning`, `ggx-microfacet-brdf`, `thickness-translucency`, `pcss-shadows`, `improved-perlin-noise`, `sky-view-lut`, `froxel-volumetric-fog`.

## Keep in mind
- Tab to the canvas to use the keys. Reduced motion starts paused.
- Linear blending pinches the twisting arm; the pose and camera do not change when you switch.
- Add `?measure` to the preview to read settled frame times in the canvas `data-measure` attribute.

## Check
```sh
pnpm exec vitest run apps/docs/registry/undertow
```
