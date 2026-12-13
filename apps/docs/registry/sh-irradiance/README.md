# sh-irradiance

Turns an environment into nine colours that light any diffuse surface from every direction, for ambient light and light probes.
It follows [Ramamoorthi and Hanrahan (2001)](https://cseweb.ucsd.edu/~ravir/papers/envmap/envmap.pdf).

## Use
```wgsl
import { ShL2, shIrradiance } from "./sh-irradiance.wgsl";
@group(0) @binding(0) var<storage, read> sh: ShL2;      // projection.coefficients
let diffuse = albedo * max(shIrradiance(sh, normal), vec3f(0.0)) / 3.14159265;
```
```ts
import { createShProjection } from "./sh-irradiance";
const projection = await createShProjection(gpu);
frame(gpu, (f) => projection.encode(f, environment)); // equirectangular Target or Texture, y up
// bind projection.coefficients as `sh`; or read them: await projection.read()
```
## Keep in mind
- The environment is equirectangular with y up: u = 0.5 looks along -z, v = 0 is straight up. `shEquirectUv` and `shEquirectDirection` convert.
- Re-run `encode` only when the environment changes; one pass reads every texel once (keep it to about 512 x 256). Each `encode` overwrites `coefficients`: keep one projection per probe.
- Nine numbers are a blur: small bright lights ring, so the opposite side can go slightly negative. Clamp at 0.
- The result is irradiance: divide by pi and multiply by the albedo for a diffuse surface.
- For coefficients you already have, fill the uniform with `shL2Uniform`.
## Check
```sh
pnpm exec vitest run apps/docs/registry/sh-irradiance
```
