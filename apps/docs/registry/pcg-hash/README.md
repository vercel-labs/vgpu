# pcg-hash

Integer hashes for per-pixel and per-thread randomness, the same bits on every GPU, and a float in [0, 1) from a hash.
They are the `pcg`, `pcg2d`, `pcg3d` and `pcg4d` of [Jarzynski and Olano (2020)](https://jcgt.org/published/0009/03/02/).

## Use
```wgsl
import { pcgHash, pcgHash3d, pcgHashToUnit } from "./pcg-hash.wgsl";
let h = pcgHash3d(vec3u(vec2u(frag.xy), frameIndex)); // one hash per pixel and frame, three u32
let jitter = vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y)); // two floats in [0, 1)
let particle = pcgHashToUnit(pcgHash(id.x ^ seed)); // one number per thread
```
```ts
import { pcgHash3dCpu, pcgHashToUnitCpu } from "./pcg-hash";
const [r] = pcgHash3dCpu([x, y, frameIndex]); // the same bits the shader got
```
## Options
| Function | In, out | Use it for |
| --- | --- | --- |
| `pcgHash` | 1 u32, 1 u32 | an index, a thread id, a seed |
| `pcgHash2d` | 2, 2 | a pixel or a grid cell |
| `pcgHash3d` | 3, 3 | a pixel and a frame, a 3D cell |
| `pcgHash4d` | 4, 4 | a pixel, a frame and a sample index |
| `pcgHashToUnit` | hash, f32 | a float in [0, 1 - 2^-24], 2^24 evenly spaced values |
## Keep in mind
- Inputs are `u32`: convert a float position to a cell first (`vec2u(floor(p))`); hashing `bitcast<u32>(p)` makes neighbouring positions unrelated, which is rarely wanted.
- A hash is not a counter. For several numbers, use the components of one call (`pcgHash4d` gives four), or hash again (`pcgHash(h.x)`); adding 1 to the input does not give an independent stream in `pcgHash3d`.
- `pcgHash3d(vec3u(0u))` is not zero; no input is special. The paper counts about 1, 0 and 30 failed BigCrush results for `pcgHash3d`, `pcgHash4d` and `pcgHash`: use the wider ones where quality matters.
- Do not seed by adding the seed to a coordinate (`pcgHash(cell.x + seed)`): the paper (section 5) shows it only translates the input, so seed 1 is seed 0 moved by one cell. Hash the seed first: `pcgHash(cell.x + pcgHash(seed))`.
- The TypeScript twins throw a `RangeError` naming the argument on a negative, fractional or too large number. Keep the MIT notices at the top of `pcg-hash.wgsl` and `pcg-hash.ts`.
- Cost: `pcgHash` is 2 multiplies, `pcgHash3d` 9, `pcgHash4d` 12, plus adds, shifts and xors; no memory.
## Check
```sh
pnpm exec vitest run apps/docs/registry/pcg-hash
```
