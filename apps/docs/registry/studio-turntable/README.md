# Studio turntable

An amber perfume bottle turns on a velvet cushion between two rectangular lights. Compare how the coating changes the metal and how each tone curve handles the bright reflections.

## Run
```sh
npx vgpu examples pull studio-turntable --out ./studio-turntable
```
Live page: `/examples/studio-turntable` once the gallery routes are integrated.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Rotate | Turn the bottle and cushion slowly |
| Drag | Stop rotation, turn the bottle and tilt the camera |
| Wheel or Zoom | Move in for a closer look |
| Tone curve | Choose Neutral, Reinhard or Hable |
| Film (nm) | Set the coating thickness on the stopper, in nanometres |
| Reset view | Restore the framing and materials |

## How it works
- `passes/room.wgsl` paints the room once. `studio-turntable.ts` blurs it for reflections and projects it into nine colours for diffuse light.
- `passes/product.wgsl` shades the mesh from `demo/model.py` with two softboxes, a coated stopper, tinted glass and cloth fibres.
- `passes/finish.wgsl` adds a backdrop and contact shadow, then maps the highlights to the screen.

## Uses
`ltc-area-lights`, `sh-irradiance`, `split-sum-ibl`, `multiscatter-energy-compensation`, `thin-film-iridescence`, `charlie-sheen`, `filmic-tone-curves`.

## Keep in mind
The liquid and contact shadow are approximations, not traced through the mesh. Smooth edges can reflect less light than expected at grazing angles. The two frame passes share a floating-point colour buffer with depth.

## Check
```sh
pnpm exec vitest run apps/docs/registry/studio-turntable
```
