# microfacet-water

Gives the colour of deep water at one point of its surface: sky reflection, sun glitter, the water's own colour and foam.
It follows Schlick's Fresnel, the GGX glitter of [Walter et al. (2007)](https://doi.org/10.2312/EGWR/EGSR07/195-206) and [Heitz (2014)](https://jcgt.org/published/0003/02/03/).

## Use
```wgsl
import { MicrofacetWater, MicrofacetWaterLight, microfacetWaterColor, microfacetWaterReflect } from "./microfacet-water.wgsl";
@group(0) @binding(1) var<uniform> shading: MicrofacetWater;
let view = normalize(scene.cameraPosition - s.position); // surface to eye
let light = MicrofacetWaterLight(sunDirection, sunLight, skyRadiance(microfacetWaterReflect(normal, view)), skyAmbient);
let color = microfacetWaterColor(shading, light, normal, view, s.position.y, foam); // linear radiance
// Waves too small to draw widen the glitter: `var rough = shading; rough.roughness = microfacetWaterFilteredRoughness(shading.roughness, lostVariance);` then shade with `rough`
// `lostVariance` is their mean per-axis slope variance, e.g. `fftOceanCascadesLostVariance` of fft-ocean (the caller connects the two)
```
```ts
import { microfacetWaterUniform } from "./microfacet-water";
draw.set({ shading: microfacetWaterUniform({ roughness: 0.2, crestHeight: 1 }) });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `scatterColor` | `[0.004, 0.016, 0.047]` | Colour of the water seen from above (linear). |
| `roughness` | 0.2 | Width of the glitter, 0.08 to 1. |
| `foamColor` | `[0.85, 0.85, 0.85]` | Colour of the foam (linear). |
| `f0` | 0.02 | Reflectance looking straight down; 0.02 for water. |
| `crestStrength` | 2 | Glow of wave tops with the sun behind them; 0 turns it off. |
| `crestHeight` | 2 | Height in metres at which that glow is complete; set it near your highest waves. |
## Keep in mind
- Normalise `normal`, `view` and `sunDirection` after interpolation; `view` points from the surface to the eye.
- `skyReflection` is the sky without the sun disc (the sun appears only as the glitter); `sunLight` is `skyViewLutSunLight` and `skyAmbient` is `skyViewLutAmbient` (sky irradiance / pi). With constants, set `sunLight` to 0 when the sun is below the horizon, or the crest glow stays on.
- `foam` is an amount from 0 to 1. `FftOceanSample.foam` is not: use `jacobianFoamSample`, or `saturate((0.9 - s.foam) / 0.325)`.
- The glitter is not clamped (up to `50 000 * sunLight` at roughness 0.12): keep `sunLight` near 1 and clamp before bloom (`min(colour, vec3f(60000.0))` only stops infinity on `rgba16float`); raise `roughness` to 0.3 or 0.4 when it flickers.
- `microfacetWaterFilteredRoughness` is never below `roughness` and at most 1; far from the camera it keeps the glitter from flickering where fading the small waves leaves a mirror (`demo/filtered-glitter.wgsl`), but at a low sun it is dimmer than the sparkle. A few multiplications.
- One 48-byte uniform, no passes or textures; per pixel one sky lookup, and `sunLight` (1) and `skyAmbient` (5) cost more per pixel: compute them per vertex or per frame.
## Check
```sh
pnpm exec vitest run apps/docs/registry/microfacet-water
```
