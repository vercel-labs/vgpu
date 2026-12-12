# owen-scrambled-sobol

Sample points that fill a square evenly at every count, converging faster than random numbers in path tracing, prefiltering and ambient occlusion; each seed is an independent randomization, the same bits on every GPU.
It follows B. Burley, ["Practical Hash-based Owen Scrambling"](https://jcgt.org/published/0009/04/01/) (JCGT 2020), with the [Joe-Kuo direction numbers](https://web.maths.unsw.edu.au/~fkuo/sobol/).

## Use
```wgsl
import { sobolOwen, sobolOwen2d, sobolOwen4d } from "./owen-scrambled-sobol.wgsl";
import { pcgHash } from "./pcg-hash.wgsl";
let seed = pcgHash(pixelIndex); // one sequence per pixel, the same every frame: a good hash, as the paper asks
let sampleIndex = frame * samplesPerFrame + s; // keep counting across frames so a progressive render converges
let lens = sobolOwen2d(sampleIndex, seed); // in [0, 1)^2
let bounce = sobolOwen4d(sampleIndex, pcgHash(seed + depth)); // four dimensions per bounce: a new seed each bounce
let one = sobolOwen(sampleIndex, 5u, seed); // any dimension; dimensions 4..7 use a derived seed
```
```ts
import { sobolOwen2dCpu } from "./owen-scrambled-sobol";
const [u, v] = sobolOwen2dCpu(i, seed); // the shader's point, bit for bit
```
## Keep in mind
- Use sample counts that are powers of two (1, 2, 4 ... per pixel): the error drops at each, and one extra sample adds error back (paper, figure 8).
- Points stratify within a group of four dimensions (0-3, 4-7 ...); groups are decorrelated by their seeds. Dimensions 0 and 1 form a (0, m, 2)-net: every 2^m points put one point in each elementary interval of area 2^-m (tested).
- Pass the sample index, not a random number: index 0, 1, 2 ... of one seed is the sequence; vary the seed per pixel, not per frame.
- `sobolOwenSobol` (unscrambled) takes dimensions 0..3 and clamps larger ones to 3; `sobolOwen` and `sobolOwenBits` take any dimension.
- The direction numbers are copied from Joe and Kuo (BSD-style): keep the notice in the header of both installed files.
- Cost: per dimension two scrambles (4 multiplies and 2 bit reversals each), a Sobol value (up to 32 xors from a 96-entry table) and two `pcgHash`.
- The TypeScript twins throw a `RangeError` naming the field on an index, dimension or seed that is not a u32.
## Check
```sh
pnpm exec vitest run apps/docs/registry/owen-scrambled-sobol
```
