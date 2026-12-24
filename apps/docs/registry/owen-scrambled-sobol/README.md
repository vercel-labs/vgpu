# owen-scrambled-sobol

Generate progressive Sobol points with [Joe–Kuo direction numbers](https://web.maths.unsw.edu.au/~fkuo/sobol/).
A binary tree swaps the two halves of each coordinate interval independently of the sample counter.

## Use
```wgsl
import { sobolOwen, sobolOwen2d, sobolOwenGroup } from "./owen-scrambled-sobol.wgsl";
let i = frame * samplesPerFrame + s; // same counter for all pixels
let lens = sobolOwen2d(i, pixelIndex); // group 0, axes 0 and 1
let light = sobolOwenGroup(i, 1u + 2u * depth, pixelIndex);
let bsdf = sobolOwenGroup(i, 2u + 2u * depth, pixelIndex);
let one = sobolOwen(i, 5u, pixelIndex); // light.y at depth zero
```
```ts
import { sobolOwen2dCpu } from "./owen-scrambled-sobol";
const [u, v] = sobolOwen2dCpu(i, pixelIndex);
```
## Keep in mind
- Keep the pixel key fixed across frames. Never hash the counter or choose dimensions by pixel. Allocate groups by path decision, not by changing the key on the same axes.
- `sobolOwen4d` is group zero. Group `g` covers dimensions `4g` through `4g + 3` (0 ≤ g < 2³⁰). Each group uses a fixed triangular change of basis, identical for all pixels.
- The first two axes of each group put one point in every dyadic box of area 2⁻ᵐ after 2ᵐ samples. This is not a guarantee about arbitrary cross-group pairs.
- `sobolOwenPlainBits` is that value before scrambling. XOR it onto `sobolOwenBits(place, dimension, seed)` to step a set shared by several pixels through time, as `misSample` in [mis-path-tracer](../mis-path-tracer) does.
- `sobolOwenBits` gives all 32 bits. Floats use the top 24 bits in [0, 1). `sobolOwenSobol` gives an unmodified axis, clamped to 0–3.
- Each coordinate costs 32 prefix hashes plus key and direction selection. The tree hashes a node before reading its next digit, so equal prefixes see the same swaps.
- The previous sequence and `sobolOwenLaineKarras` helper are gone. Regenerate deterministic outputs and restart accumulation when updating. Keep the BSD-style direction-number notices in both installed files.
- Pixel keys scramble sample values, not sample indices.
## Check
```sh
pnpm exec vitest run apps/docs/registry/owen-scrambled-sobol
```
