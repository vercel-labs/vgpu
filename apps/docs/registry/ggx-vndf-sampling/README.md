# ggx-vndf-sampling

Picks reflection directions for a rough GGX surface in proportion to what the view can see, so a path tracer converges with less noise.
It follows Eric Heitz's [Sampling the GGX Distribution of Visible Normals](https://jcgt.org/published/0007/04/01/) (2018).

## Use
```wgsl
import { ggxSampleReflection, ggxReflectionPdf } from "./ggx-vndf-sampling.wgsl";
import { ggxAnisotropicSpecular } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
// view, light in the tangent frame (tangent, bitangent, normal); view.z > 0; u: two random numbers in [0, 1)
let alpha = vec2f(roughness * roughness);            // per axis: vec2f(ax, ay) for brushed metal
let light = ggxSampleReflection(view, alpha, u);
if (light.z > 0.0) {
  let weight = ggxAnisotropicSpecular(view, light, alpha, f0) * light.z / ggxReflectionPdf(view, light, alpha);
  throughput *= weight;                             // = F G2 / G1
}
```
```ts
import { ggxSampleReflectionCpu, ggxReflectionPdfCpu } from "./ggx-vndf-sampling";
const light = ggxSampleReflectionCpu([0.6, 0, 0.8], [0.25, 0.25], [Math.random(), Math.random()]);
```
## Keep in mind
- Everything is in the tangent frame: transform view and light with your tangent, bitangent and normal first.
- A sampled direction can point below the surface; give it no light and keep it in the average.
- Alpha is roughness squared, the same convention as ggx-microfacet-brdf; keep it above about 0.002.
- The sampler follows the paper's geometry: a point spread over what the stretched view sees of a hemisphere.
- For an environment map, use `ggxSampleVisibleNormal` and `ggxVisibleNormalPdf` to prefilter by normals.
- One sample costs two square roots, a sine, a cosine and two normalizations.
## Check
```sh
pnpm exec vitest run apps/docs/registry/ggx-vndf-sampling
```
