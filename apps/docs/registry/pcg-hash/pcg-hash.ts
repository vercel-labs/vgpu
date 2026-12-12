/**
 * The CPU twins of `pcg-hash.wgsl`: the same integer hashes on the CPU, bit for bit (32-bit products
 * with `Math.imul`, results as unsigned numbers). Use them to reproduce on the CPU what a shader drew
 * (which cell got which colour), or to seed a buffer the same way.
 *
 * Every input must be an integer from 0 to 2^32 - 1; anything else throws a `RangeError` that names
 * the argument, before anything is computed.
 */
type Vec2u = readonly [number, number];
type Vec3u = readonly [number, number, number];
type Vec4u = readonly [number, number, number, number];

function checkU32(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new RangeError(`pcg-hash: ${name} must be an integer from 0 to 4294967295, got ${String(value)}`);
  }
}

function checkVector(values: readonly number[], length: number, name: string): void {
  if (!Array.isArray(values) || values.length !== length) {
    throw new RangeError(`pcg-hash: ${name} must be a list of ${length} integers, got ${String(values)}`);
  }
  values.forEach((value, index) => checkU32(value, `${name}[${index}]`));
}

const mulAdd = (value: number): number => (Math.imul(value, 1664525) + 1013904223) >>> 0;

/** `pcgHash(v)`: one u32 to one u32. */
export function pcgHashCpu(v: number): number {
  checkU32(v, 'v');
  const state = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const word = Math.imul((state >>> ((state >>> 28) + 4)) ^ state, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

/** `pcgHash2d(v)`: two u32 to two u32. */
export function pcgHash2dCpu(input: Vec2u): [number, number] {
  checkVector(input, 2, 'input');
  let x = mulAdd(input[0]);
  let y = mulAdd(input[1]);
  x = (x + Math.imul(y, 1664525)) >>> 0;
  y = (y + Math.imul(x, 1664525)) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  y = (y ^ (y >>> 16)) >>> 0;
  x = (x + Math.imul(y, 1664525)) >>> 0;
  y = (y + Math.imul(x, 1664525)) >>> 0;
  return [(x ^ (x >>> 16)) >>> 0, (y ^ (y >>> 16)) >>> 0];
}

/** `pcgHash3d(v)`: three u32 to three u32. */
export function pcgHash3dCpu(input: Vec3u): [number, number, number] {
  checkVector(input, 3, 'input');
  let [x, y, z] = [mulAdd(input[0]), mulAdd(input[1]), mulAdd(input[2])];
  for (let round = 0; round < 2; round += 1) {
    x = (x + Math.imul(y, z)) >>> 0;
    y = (y + Math.imul(z, x)) >>> 0;
    z = (z + Math.imul(x, y)) >>> 0;
    if (round === 0) [x, y, z] = [(x ^ (x >>> 16)) >>> 0, (y ^ (y >>> 16)) >>> 0, (z ^ (z >>> 16)) >>> 0];
  }
  return [x, y, z];
}

/** `pcgHash4d(v)`: four u32 to four u32. */
export function pcgHash4dCpu(input: Vec4u): [number, number, number, number] {
  checkVector(input, 4, 'input');
  let [x, y, z, w] = [mulAdd(input[0]), mulAdd(input[1]), mulAdd(input[2]), mulAdd(input[3])];
  for (let round = 0; round < 2; round += 1) {
    x = (x + Math.imul(y, w)) >>> 0;
    y = (y + Math.imul(z, x)) >>> 0;
    z = (z + Math.imul(x, y)) >>> 0;
    w = (w + Math.imul(y, z)) >>> 0;
    if (round === 0) {
      [x, y, z, w] = [(x ^ (x >>> 16)) >>> 0, (y ^ (y >>> 16)) >>> 0, (z ^ (z >>> 16)) >>> 0, (w ^ (w >>> 16)) >>> 0];
    }
  }
  return [x, y, z, w];
}

/** `pcgHashToUnit(hash)`: the top 24 bits over 2^24, a float in [0, 1) that f32 holds exactly. */
export function pcgHashToUnitCpu(hash: number): number {
  checkU32(hash, 'hash');
  return (hash >>> 8) / 16_777_216;
}
