# bruneton-precomputed-scattering
Bake clear air once, then fly from the ground to space or move the sun without another pass. The [Bruneton–Neyret model](https://doi.org/10.1111/j.1467-8659.2008.01245.x) uses Earth coefficients, solar radius and selected table sizes from [Bruneton’s 2017 demo](https://ebruneton.github.io/precomputed_atmospheric_scattering/) (BSD-3-Clause; values only).
## Use
```wgsl
import { Bruneton, brunetonSky, brunetonAerial, brunetonIrradiance } from "./bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var irradiance: texture_2d<f32>;
// In your fragment function: centre-relative km, unit directions towards scene and sun.
let sky = brunetonSky(air, molecular, aerosol, multiple, transmittance, samp, eye, view, sun);
```
```ts
import { createBrunetonAtmosphere } from './bruneton';
const a = await createBrunetonAtmosphere(gpu);
const { molecular, aerosol, multiple, transmittance, irradiance } = a;
const scene = effect(gpu, shader, { set: { air: a.uniform, samp: a.sampler, molecular, aerosol, multiple, transmittance, irradiance } });
frame(gpu, f => { a.encode(f); f.pass(output, scene); }); // repeat bake only if discarded
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| radius, height | 6360, 60 | Ground radius and air depth in km |
| rayleighHeight, mieHeight | 8, 1.2 | Scale heights in km |
| rayleigh, ozone | [.005802,.013558,.0331], [.00065,.001881,.000085] | Scattering and absorption per km |
| mie, mieExtinction | .003996, .00444 | Aerosol scattering and loss per km |
| g, albedo, orders | .8, .1, 4 | Forward scattering, reflectance and orders (1–4) |
## Resize and cleanup
No resize needed. After submission call `scene.dispose(); a.dispose();`.
## Keep in mind
- Multiply radiance by solar irradiance and draw the disc separately; helpers include `brunetonBottom`, `brunetonTop`, `brunetonPhase`, `brunetonTransmission` and `brunetonSolar`.
- Ground rays return zero transmittance: intersect the ground, shade with `brunetonIrradiance(air, transmittance, irradiance, samp, p, normal, sun)` and pass `p` instead of `view` to `brunetonAerial` for the air in front.
- Changing the medium requires a fresh 18.9 MiB including scratch and about 11 ms to recreate and bake with cached pipelines on M5 Max; ozone stays at 25 ± 15 km. Keep the BSD notice at the top of `bruneton.ts` and `bruneton.wgsl`.
- At the tested horizon, four orders were 2.5–4.2% low versus Monte Carlo and `sky-view-lut` was 1.4–4.3% low; four versus forty orders lost 1.4–2% in blue across the tested rays.
## Check
`pnpm exec vitest run apps/docs/registry/bruneton-precomputed-scattering`
