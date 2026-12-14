# Rocky coast

Waves wash around a basalt headland under low clouds.
Change the depth and wind to see how a shelf affects the swell, then look down at the relief in the wet stone.

## Run
Open `/examples/rocky-coast` or `/preview/examples/rocky-coast` in the docs app.
The gallery command `npx vgpu examples pull rocky-coast --out ./rocky-coast` does not yet serve registry examples.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag or arrow keys | Look around from the ledge. |
| Scroll | Raise or lower the camera. |
| Depth (m), Wind (m/s) | Change the wave spectrum and clear the foam history. |
| Motion | Run or pause time. |
| Reset view | Restore camera, wind and depth. |

## How it works
- `geology.ts` fractures dipping beds into ledges, stacks and loose blocks. `passes/land.wgsl` maps the shelf from above.
- `rocky-coast.ts` advances the waves, retains film and stain heights and carries foam forward where waves compress.
- `passes/sky.wgsl` combines the atmosphere and clouds after the sky tables and cloud view are ready.
- `passes/rock.wgsl` traces grooves and barnacle rims in tiled stone; `passes/sea.wgsl` displaces a second grid and breaks up foam near the shore.
- `passes/spray.wgsl` lifts wisps where the water reaches the rocks; `passes/grade.wgsl` maps the lighting to the display.

## Uses
- `pcg-hash`, `simplex-noise`, `octahedral-encoding`, `parallax-occlusion-mapping`, `histogram-preserving-tiling`, `ggx-microfacet-brdf`
- `tma-wave-spectrum`, `fft-ocean`, `wetting-history`, `jacobian-foam`, `microfacet-water`, `sky-view-lut`, `raymarched-cloud-layer`

## Keep in mind
- The sea repeats after 160 metres; one depth applies across the patch. Shore foam suggests impact, not fluid collision.
- The grids cover a limited viewing angle. Clouds render at half resolution and the canvas uses one device pixel per CSS pixel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/rocky-coast
```
