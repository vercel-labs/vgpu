# thin-film-iridescence

Paints the shifting rainbow colours of soap bubbles, oil slicks and heat-tinted or anodised metal.
It follows the thin-film model of [Belcour and Barla (2017)](https://belcour.github.io/blog/research/publication/2017/05/01/brdf-thin-film.html).

## Use
```wgsl
import { thinFilmFresnel } from "./thin-film-iridescence.wgsl";
import { ggxDistribution, ggxVisibility } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
// cosine: N.V for image-based light, V.H for a direct light; film thickness in nm, film index, base index and absorption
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
- Keep `etaFilm * thickness` under about 2000 nm: beyond, the 32 sampled wavelengths alias into noise (a soap film can be 1500 nm thick, a titanium oxide film about 800 nm).
- It replaces the Fresnel term: a thickness of 0 gives back the plain reflectance of the base.
- Each call evaluates 32 wavelengths with complex arithmetic, about 30 to 50 times the paper's Fourier form: fine per pixel, heavy per sample.
- `thinFilmReflectance` gives one wavelength, for a spectral renderer.
## Check
```sh
pnpm exec vitest run apps/docs/registry/thin-film-iridescence
```
