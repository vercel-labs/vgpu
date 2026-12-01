# Gerstner waves

Ocean surface as a sum of Gerstner waves (Fournier and Reeves 1986,
[doi:10.1145/15886.15894](https://doi.org/10.1145/15886.15894)). `gerstner.wgsl` holds structs and
functions only; your entry shader declares the uniform. `gerstner.ts` is the same formula on the CPU.

## Use it in an entry shader

```wgsl
import { GerstnerWaves, gerstnerSample } from "./gerstner.wgsl";

@group(0) @binding(0) var<uniform> waves: GerstnerWaves;

// in a vertex stage: p0 is the rest position (x, z), time is in seconds
let s = gerstnerSample(waves, p0, time); // s.position, s.normal
```

`gerstnerDisplacement(waves, p0, time)` returns `position - (p0.x, 0, p0.y)` when you only need the offset.

## Set the uniform

```ts
import { DEFAULT_WAVES, gerstnerUniform, sampleGerstner } from "./gerstner";

draw.set({ waves: gerstnerUniform({ waves: DEFAULT_WAVES, gravity: 9.81 }) });
const { position, normal } = sampleGerstner({ waves: DEFAULT_WAVES }, x, z, time); // CPU twin
```

`p0` / `(x, z)` is a particle's rest position. The returned position is shifted horizontally, so
`sampleGerstner(o, worldX, worldZ, t).position[1]` is not the water height at `(worldX, worldZ)`.
For that height, solve for the rest position (a few fixed-point iterations: `rest = world - (position.xz - rest)`,
starting at `rest = world`) and read `position[1]` there. For many samples, call `prepareGerstner`
once and use `sampleGerstnerPrepared`.

Each wave has a `direction` (normalized for you), a `wavelength` in metres and a `steepness` in
[0, 1]. At most 8 waves; more throws. `gravity` defaults to 9.81.

Keep the sum of the steepness values at or below 1, or crests loop. Nothing clamps it.
`DEFAULT_WAVES` is four waves summing to 0.8.

## Check and demo

```sh
pnpm exec vitest run apps/docs/registry
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON apps/docs/registry/gerstner-waves/demo/render.ts <out-dir>
```

The tests cover the maths on the CPU and compare the shader against `gerstner.ts` on the native
adapter (skipped with a message when none is available). The demo writes two 1280 x 720 PNGs
(t = 0 s and 1.5 s) and prints the median frame time of the 256 x 256 particle grid.
