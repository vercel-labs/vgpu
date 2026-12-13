# bruneton-precomputed-scattering

Bake a clear atmosphere once and move the sun or fly out of it without rebuilding the tables. This follows [Bruneton and Neyret (2008), revised in 2017](https://ebruneton.github.io/precomputed_atmospheric_scattering/).

## Use
```wgsl
import { Bruneton, brunetonSky } from "./bruneton.wgsl";
// In your fragment function, with the bindings below:
let sky = brunetonSky(air, molecular, aerosol, multiple, transmittance, samp, eye, view, sun);
```
```ts
import { createBrunetonAtmosphere } from './bruneton';
const a = await createBrunetonAtmosphere(gpu);
const { molecular, aerosol, multiple, transmittance, irradiance } = a;
const scene = effect(gpu, shader, { set: { air: a.uniform, samp: a.sampler, molecular, aerosol, multiple, transmittance, irradiance } });
frame(gpu, f => { a.encode(f); f.pass(output, scene); }); // first frame only
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| radius, height | 6360, 60 | Planet radius and shell depth in km |
| rayleighHeight, mieHeight | 8, 1.2 | Density scale heights in km |
| rayleigh | [.005802,.013558,.0331] | Molecular scattering per km |
| ozone | [.00065,.001881,.000085] | Absorption per km at 25 km |
| mie, mieExtinction | .003996, .00444 | Aerosol scattering and total loss per km |
| g, albedo, orders | .8, .1, 4 | Forward scattering, ground reflectance and orders (1–4) |
## Resize and cleanup
```ts
scene.dispose(); a.dispose(); // after submission; resizing never changes the tables
```
## Keep in mind
- Use centre-relative km, unit directions towards the scene and sun, and multiply radiance by your solar irradiance; draw the disc separately.
- `brunetonAerial` takes an unobstructed endpoint instead of `view` and returns radiance and transmittance for that segment.
- `brunetonIrradiance(air, transmittance, irradiance, samp, p, normal, sun)` returns sun and sky separately; tilted sky uses a visible fraction approximation.
- Four orders cost 15 passes once and 18.88 MiB including scratch; use `sky-view-lut` for cheaper near-ground views.
- Recreate for a different medium and repeat `encode` if you discarded the first frame.
## Check
`pnpm exec vitest run apps/docs/registry/bruneton-precomputed-scattering`
