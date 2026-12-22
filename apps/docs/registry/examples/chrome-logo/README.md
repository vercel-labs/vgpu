# Chrome Logo

The vercel.com/x logomark starts as flat ink and turns into liquid chrome along a diagonal front, then turns toward the pointer. It shows a vector mask inflated into a slab with a distance field and ray marched against a studio HDRI (high dynamic range environment image).

## Run
```sh
npx vgpu registry pull example:chrome-logo --out ./chrome-logo
```

Live page: `/examples/chrome-logo`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Pointer (mouse or pen) | Turns the logo and moves its reflection toward the pointer; touch is ignored |
| Replay reveal | Restarts the flat-ink-to-chrome reveal |
| Dark page | Black backdrop and light flat ink before the reveal |
| Tilt | How far the logo turns toward the pointer, in radians |
| Exposure, Contrast | Brightness and contrast of the reflected studio |
| Reflection blur | Extra blur of the reflection, in environment mip levels |
| Dispersion | Chromatic fringe on highlights |

## How it works
- Once, at load (`pipeline.ts`): `mask.wgsl` rasterizes the logomark into a 1024² mask, and `blur.wgsl` blurs it at several widths.
- `seed.wgsl` and `jump-flood.wgsl` find each texel's nearest outline point; `field.wgsl` turns that into a signed distance, an inflated height and its gradient, and `rim.wgsl` stores the side-wall directions.
- `decode-rgbe.wgsl` decodes the packed HDRI into linear light, and `downsample.wgsl` builds a 7-level blur chain from it.
- Every frame: `march.wgsl` ray marches the slab in one fullscreen pass, reflecting the chain level that matches how fast the normal turns, behind the reveal front.

## Keep in mind
- The HDRI is a 199 KB PNG fetched from `/examples/chrome-logo/studio-small-08.rgbe.png`; RGBE stores a shared exponent in alpha, so it must load without color conversion or premultiplied alpha.
- The one-time field passes run at 1024² with 11 jump-flood steps; after that, each frame costs one fullscreen march at a device pixel ratio clamped to 1 to 2.
- With `prefers-reduced-motion`, the chrome shows at once, without the idle sway or the ripples.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/chrome-logo
```
