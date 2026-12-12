# thin-film-iridescence

Paints the shifting rainbow colours of soap bubbles, oil slicks and heat-tinted or anodised metal.
It follows the thin-film model of [Belcour and Barla (2017)](https://belcour.github.io/blog/research/publication/2017/05/01/brdf-thin-film.html).

## Use
```wgsl
import { thinFilmFresnel } from "./thin-film-iridescence.wgsl";
// cosine of the view (or V.H for a light), film thickness in nm, film index, base index and absorption
// at 650, 550 and 450 nm (absorption 0 for glass; base index 1 for a soap bubble in air)
let fresnel = thinFilmFresnel(dot(n, v), 380.0, 1.33, vec3f(1.5), vec3f(0.0));
let specular = ggxDistribution(n, h, alpha) * ggxVisibility(nv, nl, alpha) * fresnel; // instead of Schlick
```
```ts
import { thinFilmFresnelCpu } from "./thin-film-iridescence";
const rgb = thinFilmFresnelCpu(1, 380, 1.33, [1.5, 1.5, 1.5], [0, 0, 0]);
```
## Keep in mind
- Thickness is in nanometres. The colours live between about 100 and 1000 nm; thinner films look plain.
- Above about 1500 nm the 32 sampled wavelengths start to alias into noise.
- It replaces the Fresnel term: a thickness of 0 gives back the plain reflectance of the base.
- Each call evaluates 32 wavelengths with complex arithmetic: fine per pixel, heavy per sample.
- `thinFilmReflectance` gives one wavelength, for a spectral renderer.
## Check
```sh
pnpm exec vitest run apps/docs/registry/thin-film-iridescence
```
