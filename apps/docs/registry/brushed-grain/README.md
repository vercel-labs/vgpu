# brushed-grain

Add straight or concentric brush marks to a material without a texture.
The strips below the panel and dial show the grain without lighting.

## Use
For brushed metal under one light, import `ggx-microfacet-brdf` alongside `brushed-grain`.
Use local position `p`, unit normal `n` and unit directions `v` and `l` toward the eye and light, all in the same frame.

```wgsl
import { brushedGrainFrequency, brushedGrainLinear, brushedGrainCircular } from "./brushed-grain.wgsl";
import { ggxAlphaFromRoughness, ggxSpecular } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
let frequency = brushedGrainFrequency(width);
let grain = brushedGrainLinear(p, vec2f(1,0), frequency, 27u);
// For a dial centred on local Z, use brushedGrainCircular(p, frequency, 27u) instead.
let normal = normalize(n + 0.004 * grain.xyz);
let roughness = clamp(0.3 + 0.04 * grain.w, 0.05, 1.0);
let steel = vec3f(0.55,0.53,0.49);
let specular = ggxSpecular(normal, v, l, ggxAlphaFromRoughness(roughness), steel);
let radiance = specular * saturate(dot(normal, l)) * lightColor;
```

## Options
- Pass a positive panel width or dial diameter in the same units as `p`. A width of 2 gives `(96,96,3)`; double the width to halve the frequencies.
- The default spans 192 noise units across and in depth, but only 6 along the marks so the scratches stay long. Supply your own nonnegative vector for finer control.
- The linear direction lies in XY and defaults to horizontal at lengths up to 1e-8. The last argument is an unsigned seed.
- Append `Cpu` to each function name for the TypeScript version, using tuples for vectors.

## Keep in mind
- XYZ is a bump direction, not a unit normal. W is signed variation in [-1, 1]. Use both with your own lighting if preferred.
- Circular marks fade their radial slope within one grain interval of the axis. Centre the position before sampling.
- For distant surfaces, fade the effect as the marks become smaller than a pixel.

## Check
```sh
pnpm exec vitest run apps/docs/registry/brushed-grain
```
