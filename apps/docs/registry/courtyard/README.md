# Courtyard

Watch light move over a table, a potted orange tree and a stair from noon to dusk. Compare two ways of softening sunlight and isolate the shade at surface contacts.

## Run
Open `/examples/courtyard` or `/preview/courtyard` in the docs app.
The gallery command `npx vgpu examples pull courtyard --out ./courtyard` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag / scroll | Orbit across the open side / zoom. |
| Hour | Set the sun from 12 to 18 and pause. |
| Time of day | Move the sun back and forth. |
| Moment shadows | Switch from contact-hardening shadows to filtered moments. |
| Ambient occlusion | On, Only (visibility in grey) or Off. |
| Reset view | Restore camera, light and shading. |

## How it works
- `courtyard.ts` updates the sky from the sun direction.
- `passes/shadow.wgsl` draws the light depth; moment mode then filters it.
- `passes/surfaces.wgsl` writes camera distance and surface data for the ambient pass.
- `passes/visibility.wgsl` interleaves fixed sample rotations for soft shadows or filters the moment map.
- `passes/lighting.wgsl` filters visibility on the receiving surface and shades the materials with GGX.
- `passes/resolve.wgsl` downsamples the picture to smooth thin edges.

## Uses
`ggx-microfacet-brdf`, `sky-view-lut`, `pcss-shadows`, `moment-shadow-mapping`, `scalable-ambient-obscurance`.

## Keep in mind
- Small casters may disappear between shadow samples; filtered moments can leak light through multiple layers.
- Ambient occlusion sees only what is on screen. At 720p the scene shades four samples per pixel; larger targets reduce that ratio.
- `demo/model.py` exports the original mesh; pass an output directory after `--` in a fresh background session.

## Check
```sh
pnpm exec vitest run apps/docs/registry/courtyard
```
