# Wind meadow

Gusts cross a hillside of grass in front of the setting sun.
Each blade bends on its own and lets light through its tip.

## Run
Open `/examples/wind-meadow` or `/preview/examples/wind-meadow` for the full canvas.
The gallery command `npx vgpu examples pull wind-meadow --out ./wind-meadow` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag or arrow keys | Look around. |
| Wheel or Height (m) | Raise or lower the camera. |
| Wind | Set the strength of the gusts. |
| Exposure | Brighten or darken the picture. |
| Pause | Stop the breeze and camera drift. |

## How it works
- `wind-meadow.ts` builds the sky tables, places the blades and updates their curves and visibility.
- `passes/sky.wgsl` draws the sky and three distant ridges into a high dynamic range target.
- `passes/grass.wgsl` draws near and far strips with dark roots and light through the tips.
- `passes/finish.wgsl` compresses highlights and encodes the result for the display.

## Uses
`bezier-blade-grass`, `thickness-translucency`, `sky-view-lut`, `oklab-color` and `improved-perlin-noise`.

## Keep in mind
- The field has 420,000 blades in a 20 metre square; the distant hills are silhouettes.
- Reduced motion starts paused and the canvas draws one pixel per CSS pixel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/wind-meadow
```
