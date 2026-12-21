# improved-perlin-noise

Smooth gradient noise in 2D and 3D, its analytic gradient, and fractal sums of it, the same on every GPU.
It follows K. Perlin, ["Improving Noise"](https://mrl.cs.nyu.edu/~perlin/paper445.pdf) (SIGGRAPH 2002), hashed with `pcg-hash`.

## Use
```wgsl
import { perlinNoise2, perlinNoise3, perlinNoise3Gradient, perlinFbm3 } from "./improved-perlin-noise.wgsl";
let h = perlinNoise2(uv * 8.0, 0u); // in [-1.04, 1.04]; one cell of the lattice is one bump
let g = perlinNoise3Gradient(vec3f(xz * 2.0, 0.0), seed); // g.xyz = gradient, g.w = the noise
let normal = normalize(vec3f(-2.0 * g.x, 1.0, -2.0 * g.y)); // the height field y = g.w over xz (the 2 is the scale)
let clouds = perlinFbm3(position, seed, 5u, 2.0, 0.5); // octaves, lacunarity, gain
```
```ts
import { perlinNoise3Cpu, perlinFbm3Cpu } from "./improved-perlin-noise";
const height = perlinFbm3Cpu([x, y, z], { octaves: 5 }); // the shader's value, in doubles
```
## Options of `perlinFbm3` and `perlinFbm3Cpu`
| Name | Default (TypeScript) | What it changes |
| --- | --- | --- |
| `octaves` | 5 | Number of layers; 0 gives 0. |
| `lacunarity` | 2 | Frequency ratio between layers. |
| `gain` | 0.5 | Weight ratio between layers; higher is rougher. |
| `seed` | 0 | Another field (the seed is hashed); octave o uses `seed + o`. |
WGSL has no defaults: pass all four.
## Keep in mind
- The noise is 0 on every lattice point (integer coordinates). Offset the input (`p + 0.37`) if a sample grid lines up with it.
- Values lie in [-1.0364, 1.0364] (the bound over every gradient choice; random points rarely pass 0.99); they are not uniform: most lie in [-0.5, 0.5]. Multiply by 0.965 if you need [-1, 1].
- The gradient is exact for the noise (continuous across cells, like the value); `perlinNoise2` is the 3D noise at z = 0, so its gradient is the xy of `perlinNoise3Gradient(vec3f(p, 0.0), seed)`.
- f32 coordinates lose detail far from the origin: at 10 000 the step is 0.001 of a cell. Wrap or rebase large coordinates.
- Values differ from the paper's Java code: the permutation table is replaced by `pcgHash` (see `meta.ts`).
- Cost per call: 8 hashes (24 `pcgHash`, 48 integer multiplies) and 8 dot products for `perlinNoise3`, 4 for `perlinNoise2`; `perlinFbm3` is `octaves` times `perlinNoise3`.
## Check
```sh
pnpm exec vitest run apps/docs/registry/improved-perlin-noise
```
