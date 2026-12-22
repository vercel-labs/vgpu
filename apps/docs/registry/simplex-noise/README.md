# simplex-noise

Smooth noise in 2D, 3D and 4D with the analytic gradient in 3D: n + 1 corners per sample, no axis-aligned look, the same on every GPU.
It follows Kenneth Perlin’s *Standard for perlin noise* (2005), hashed with `pcg-hash`. See also Stefan Gustavson’s [Simplex noise demystified](https://github.com/stegu/perlin-noise/blob/master/simplexnoise.pdf).

## Use
```wgsl
import { simplexNoise2, simplexNoise3, simplexNoise3Gradient, simplexNoise4 } from "./simplex-noise.wgsl";
let h = simplexNoise2(uv * 6.0, 0u); // in [-1, 1]
let g = simplexNoise3Gradient(position, seed); // g.xyz = gradient, g.w = the noise
let looped = simplexNoise4(vec4f(uv * 4.0, cos(angle), sin(angle)), 0u); // a 2D field that loops as angle goes round
```
```ts
import { simplexNoise3Cpu } from "./simplex-noise";
const value = simplexNoise3Cpu([x, y, z], seed); // the shader's value, in doubles
```
## Options
| Function | Corners | Cost (hashes, then kernel) |
| --- | --- | --- |
| `simplexNoise2` | 3 | 6 `pcgHash`, 3 kernels |
| `simplexNoise3` | 4 | 12 `pcgHash`, 4 kernels (gradient noise: 8 corners) |
| `simplexNoise4` | 5 | 20 `pcgHash`, 5 kernels (gradient noise would need 16) |
| `simplexNoise3Gradient` | 4 | as `simplexNoise3`, plus about 30 multiply-adds |
## Keep in mind
- The noise is 0 on lattice points of the skewed grid (the origin among them): offset the input if a sample grid lines up with it.
- Values stay inside [-1, 1] (measured maxima 0.990, 0.988, 0.982 for 2D, 3D, 4D) and are smaller on average than `improved-perlin-noise`.
- The kernel radius is r^2 = 0.5, not Perlin’s 0.6, so the noise and its gradient are continuous everywhere.
- f32 coordinates lose detail far from the origin: wrap or rebase coordinates above a few thousand.
- The TypeScript twins throw a `RangeError` naming the field on a coordinate that is not finite or a seed that is not a u32.
## Check
```sh
pnpm exec vitest run apps/docs/registry/simplex-noise
```
