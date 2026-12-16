# Evening gust

A strip of moonlight crosses the grass beyond a lantern-lit deck.
Watch how the same wind moves curved blades nearby and crossed planes in the distance.

## Run

Open `/examples/evening-gust` or `/preview/examples/evening-gust` for the full canvas.
The gallery command `npx vgpu examples pull evening-gust --out ./evening-gust` does not yet serve registry examples.

## Controls

| Control | What it changes |
| --- | --- |
| Speed | Scale the scene clock from still to double speed. |
| Stepped light | Compare soft bands in the shafts with continuous light. |
| Ambient occlusion | Darken ambient light where the timbers meet. |
| Pause | Hold the present frame. Reduced motion starts paused. |

## How it works

- `passes/shadow.wgsl` projects the 3D shelter onto a depth map for the fog in `scene.ts`.
- `passes/plate.wgsl` layers clouds over the sky and paints the ridges. Only this layer gets the brush filter.
- `passes/field.wgsl` bends the grass at both distances and stores its depth alongside its colour. `passes/depth.wgsl` traces the shelter for ambient occlusion.
- `passes/shelter.wgsl` traces solid planks, posts, braces and lanterns against the grass depth, then scatters moonlight and warm lantern light through the mist. Dust fades in and out as it crosses each pool of light.
- `passes/finish.wgsl` concentrates bloom around the paper shades, compresses highlights and adds fine grain.

## Uses

`ray-primitive-intersections`, `scalable-ambient-obscurance`, `sky-view-lut`, `raymarched-cloud-layer`, `simplex-noise`, `anisotropic-kuwahara`, `card-grass`, `bezier-blade-grass`, `thickness-translucency`, `banded-diffuse-ramp`, `warm-cool-tone-shading`, `depth-normal-edge-lines`, `froxel-volumetric-fog`, `stepped-gradient`, `pyramid-bloom`, `brushed-grain`, `filmic-tone-curves`.

## Keep in mind

Choose Night, Sunrise or Day to move the light across the ridge. Reduced motion skips the transition. Only Night lights the lanterns. Move the mouse to orbit a point four metres ahead. Leave the canvas to recenter. The hills are painted and the vines are cutouts. The backdrop runs at half resolution, while the 44,000 blades and 9,700 tufts draw at one pixel per CSS pixel.

## Check

```sh
pnpm registry:check evening-gust
```
