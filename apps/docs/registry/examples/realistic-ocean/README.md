# Realistic ocean

Open sea to the horizon at golden hour: swell, waves and centimetre ripples, a sun path of glints, light through backlit crests, whitecaps and ray-marched cumulus. It is built from [fft-ocean](../../fft-ocean), [jacobian-foam](../../jacobian-foam), [microfacet-water](../../microfacet-water), [sky-view-lut](../../sky-view-lut), [raymarched-cloud-layer](../../raymarched-cloud-layer) and [pyramid-bloom](../../pyramid-bloom), plus the glue they lack.

## Run
Live page: `/examples/realistic-ocean`.
This example runs on the site and is not available through `npx vgpu examples pull`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag / scroll | Look around / rise or sink |
| Sun elevation (°), Sun azimuth (°) | Where the sun is |
| Wind (m/s) | Size of the waves; a new wind clears the foam |
| Cloud coverage | How much of the sky is cumulus, 0 to 1 |
| Exposure | Brightness |

## How it works
- fft-ocean simulates three wave fields (1000, 120 and 15 m), `realistic-ocean.ts`.
- jacobian-foam marks whitecaps where the swell folds, faded over frames.
- `passes/sky.wgsl` draws the sky-view-lut atmosphere, thin clouds and the cumulus of raymarched-cloud-layer.
- `passes/water.wgsl` shades the water with microfacet-water, the crest glow and the foam lace.
- pyramid-bloom blurs the bright parts, then `passes/tonemap.wgsl` grades the picture with an ACES fit.

## Uses
`fft-ocean`, `jacobian-foam`, `microfacet-water`, `sky-view-lut`, `raymarched-cloud-layer`, `pyramid-bloom`.

## Keep in mind
- Foam builds up over frames: pass the real `deltaSeconds` and call `ocean.reset()` after a jump in time.
- Keep the camera at least 2 m above the sea and move it slowly: the water mesh follows it.
- Keep `time` under about ten minutes: the 15 m field turns fast.
- The cumulus are not reflected and cast no shadow. A frame takes about 4.9 ms at 1600 x 900 (`frameMs` in `meta.ts`), 3.2 ms of it the cumulus.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/realistic-ocean
```
