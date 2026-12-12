# ggx-microfacet-brdf

Gives the terms of a physically based surface: how rough highlights spread, how they dim at grazing angles, and the diffuse part.
It follows the GGX model of [Walter et al. (2007)](https://doi.org/10.2312/EGWR/EGSR07/195-206) with [Heitz (2014)](https://jcgt.org/published/0003/02/03/)'s visibility, Schlick's Fresnel and Burley's diffuse.

## Use
```wgsl
import { ggxAlphaFromRoughness, ggxBurleyDiffuse, ggxSpecular } from "./ggx-microfacet-brdf.wgsl";
let alpha = ggxAlphaFromRoughness(roughness); // perceptual roughness 0..1 -> GGX alpha
let nl = saturate(dot(n, l));                 // n, v, l unit; v and l point away from the surface
let h = normalize(v + l);
let diffuse = albedo * ggxBurleyDiffuse(max(dot(n, v), 1e-4), nl, dot(l, h), roughness);
let specular = ggxSpecular(n, v, l, alpha, f0); // f0: vec3f(0.04) for plastic, the colour for a metal
let radiance = (diffuse + specular) * nl * lightColor;
```
```ts
import { ggxAlphaFromRoughness, ggxSpecularCpu } from "./ggx-microfacet-brdf";
const brdf = ggxSpecularCpu([0, 0, 1], [0, 0, 1], [0, 0, 1], ggxAlphaFromRoughness(0.5), [0.04, 0.04, 0.04]);
```
## Keep in mind
- Every function takes `alpha = roughness^2` except `ggxBurleyDiffuse`, which takes the roughness itself.
- Keep alpha above about 0.002 (roughness 0.045): smaller values overflow at the centre of the highlight.
- The results are BRDF values: multiply by `nl` and the light's colour; for a metal pass no diffuse.
- For brushed metal use `ggxAnisotropicSpecular(viewLocal, lightLocal, vec2f(ax, ay), f0)` with view and light in the tangent frame (tangent, bitangent, normal).
- A few dozen operations per light: no textures, no tables.
## Check
```sh
pnpm exec vitest run apps/docs/registry/ggx-microfacet-brdf
```
