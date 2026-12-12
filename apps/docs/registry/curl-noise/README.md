# curl-noise

Divergence-free velocity fields for smoke, dust and particles: they swirl without sources or sinks, so particles never bunch up or thin out.
It follows Bridson, Hourihan and Nordenstam, ["Curl-Noise for Procedural Fluid Flow"](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf) (SIGGRAPH 2007), over `improved-perlin-noise`.

## Use
```wgsl
import { curlNoise3 } from "./curl-noise.wgsl";
let v = 0.5 * curlNoise3(particle.position * 0.5, time, 0u); // one eddy per 2 units; |v| about 1 to 3 per cell, times the 0.5 scale
particle.position += v * speed * dt; // advect: the field has no divergence at any time
```
```ts
import { curlNoise3Cpu } from "./curl-noise";
const [vx, vy, vz] = curlNoise3Cpu([x, y, z], time); // the shader's velocity, in doubles
```
## Options
| Name | What it changes |
| --- | --- |
| `position` | Where to sample; scale it to set the size of the eddies (one lattice cell is one eddy). |
| `time` | Moves each potential component along its own direction; any clock unit. Keep it at 0 for a still field. |
| `seed` | Another field. Seeds `s`, `s + 1`, `s + 2` are used, so step seeds by 3 for unrelated fields. |
## Keep in mind
- Divergence-free is exact for the field, not for a step: an Euler step of a large `dt` still drifts. Use a midpoint step, or small `dt`, when density must stay even.
- The flow ignores obstacles: the paper's boundary modulation (multiply the potential by a ramp of the distance to a solid) is not included; `curlNoiseCurl(g0, g1, g2)` takes the gradients of your own potential for that.
- Its speed varies: about 1 to 3, sometimes more, per lattice cell (multiply by your position scale for world units). Normalize it if you want steady speed (the divergence is then no longer zero).
- Cost: 3 `perlinNoise3Gradient` (24 lattice hashes) per call.
- The TypeScript twin throws a `RangeError` naming the field on a coordinate or time that is not finite, or a seed that is not a u32.
## Check
```sh
pnpm exec vitest run apps/docs/registry/curl-noise
```
