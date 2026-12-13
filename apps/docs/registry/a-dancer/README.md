# A dancer

A figure turns in an amber spotlight for four seconds. Pause at the start and switch to linear blending to see the waist and wrists narrow.

## Run
```sh
npx vgpu examples pull a-dancer --out ./a-dancer
```
Open `/preview/examples/a-dancer` in the docs app with WebGPU enabled.

## Controls
| Control | What it changes |
| --- | --- |
| Linear blend | Switch from dual quaternions to a weighted sum of transformed vertices. |
| Play / Seconds | Play the loop or pause at a precise pose. |
| Drag or Orbit / Zoom | Turn the camera or move in on the waist. |

## How it works
- `pose.ts` samples the eight joints in `turn.gltf.json` and combines them with the inverse bind matrices.
- The same pose draws a floor shadow and the figure.
- A final draw adds the atlas type and two curved strokes.

## Uses
`dual-quaternion-skinning`, `msdf-text`, `loop-blinn-curves`, `charlie-sheen`, `ggx-microfacet-brdf`.

## Keep in mind
- The floor shadow is a planar projection, not a shadow map or a self-shadow.
- The camera is orthographic; zoom in to compare the two modes at the same time.
- Reduced motion starts paused. Append `?measure` for the settled frame times in the canvas `data-measure` attribute.

## Check
```sh
pnpm exec vitest run apps/docs/registry/a-dancer
```
