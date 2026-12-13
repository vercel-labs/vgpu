/**
 * The reference of `pcg-hash`, test support only: the listings of Jarzynski and Olano, "Hash Functions
 * for GPU Rendering" (JCGT 9(3), 2020), transcribed line by line in `BigInt` arithmetic reduced modulo
 * 2^32 after every operation. `pcg` is in the supplementary document (O'Neill's PCG, one round of its
 * RXS-M-XS output permutation); `pcg2d` is there too; `pcg3d` and `pcg4d` are in the paper, section 6.
 * Written from the paper, not from `pcg-hash.wgsl` or `pcg-hash.ts`, so the tests compare two
 * independent transcriptions.
 */
const MASK = 0xffff_ffffn;

const u = (value: bigint): bigint => value & MASK;

/** `uint pcg(uint v)` of the supplement. */
export function pcgReference(v: number): number {
  const state = u(BigInt(v) * 747796405n + 2891336453n);
  const word = u(((state >> ((state >> 28n) + 4n)) ^ state) * 277803737n);
  return Number((word >> 22n) ^ word);
}

/** `uint2 pcg2d(uint2 v)` of the supplement. */
export function pcg2dReference(input: readonly [number, number]): [number, number] {
  let [x, y] = input.map((value) => u(BigInt(value) * 1664525n + 1013904223n)) as [bigint, bigint];
  x = u(x + y * 1664525n);
  y = u(y + x * 1664525n);
  x ^= x >> 16n;
  y ^= y >> 16n;
  x = u(x + y * 1664525n);
  y = u(y + x * 1664525n);
  x ^= x >> 16n;
  y ^= y >> 16n;
  return [Number(x), Number(y)];
}

/** `uint3 pcg3d(uint3 v)` of the paper. */
export function pcg3dReference(input: readonly [number, number, number]): [number, number, number] {
  let [x, y, z] = input.map((value) => u(BigInt(value) * 1664525n + 1013904223n)) as [bigint, bigint, bigint];
  x = u(x + y * z);
  y = u(y + z * x);
  z = u(z + x * y);
  x ^= x >> 16n;
  y ^= y >> 16n;
  z ^= z >> 16n;
  x = u(x + y * z);
  y = u(y + z * x);
  z = u(z + x * y);
  return [Number(x), Number(y), Number(z)];
}

/** `uint4 pcg4d(uint4 v)` of the paper. */
export function pcg4dReference(input: readonly [number, number, number, number]): [number, number, number, number] {
  let [x, y, z, w] = input.map((value) => u(BigInt(value) * 1664525n + 1013904223n)) as [bigint, bigint, bigint, bigint];
  x = u(x + y * w);
  y = u(y + z * x);
  z = u(z + x * y);
  w = u(w + y * z);
  x ^= x >> 16n;
  y ^= y >> 16n;
  z ^= z >> 16n;
  w ^= w >> 16n;
  x = u(x + y * w);
  y = u(y + z * x);
  z = u(z + x * y);
  w = u(w + y * z);
  return [Number(x), Number(y), Number(z), Number(w)];
}

/** The float of the contract: the top 24 bits of `hash`, over 2^24, exact in f32 and in doubles. */
export function pcgToUnitReference(hash: number): number {
  return Math.floor(hash / 256) / 16_777_216;
}
