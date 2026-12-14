# Courtyard

Watch light move over a table, a potted orange tree and a stair from noon to dusk. Compare two ways of softening sunlight and isolate the shade at surface contacts.

## Run
Open `/examples/courtyard` or `/preview/examples/courtyard` in the docs app.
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
- `passes/lighting.wgsl` compares before filtering, then shades the rounded forms with material-specific highlights.
- A final luma pass smooths stair and railing silhouettes after tone mapping.

## Uses
`sky-view-lut`, `pcss-shadows`, `moment-shadow-mapping`, `scalable-ambient-obscurance`,
`depth-footprint`, `ggx-microfacet-brdf`, `luma-edge-aa`.

## Keep in mind
- Small casters may disappear between shadow samples; filtered moments can leak light through multiple layers.
- Ambient occlusion sees only what is on screen. The canvas uses up to twice the CSS resolution.
- Rebuild in a fresh process: `blender -b --factory-startup --python-exit-code 1 -P demo/model.py -- out`.
- Keep `out/patio.blend` for editing and copy `out/patio.gltf.json` beside `mesh.ts` for rendering.

## Check
```sh
pnpm exec vitest run apps/docs/registry/courtyard
```
