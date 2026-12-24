/**
 * The CPU twins of `owen-scrambled-sobol.wgsl` (same bits), and the direction numbers of its first
 * dimensions. Use them to know on the CPU which points a shader drew, or to fill a buffer of samples.
 *
 * Wrong input throws a `RangeError` that names the field, before anything is computed: an index, seed or
 * dimension that is not an integer from 0 to 2^32 - 1.
 *
 * SOBOL_OWEN_DIRECTIONS are rows d = 2, 3, 4 of new-joe-kuo-6.21201 by S. Joe and F. Y. Kuo, expanded to
 * 32 bits with their recurrence; dimension 0 is the radical inverse.
 *   Copyright (c) 2008, Frances Y. Kuo and Stephen Joe
 *   All rights reserved.
 *   Redistribution and use in source and binary forms, with or without modification, are permitted
 *   provided that the following conditions are met:
 *     * Redistributions of source code must retain the above copyright notice, this list of conditions
 *       and the following disclaimer.
 *     * Redistributions in binary form must reproduce the above copyright notice, this list of
 *       conditions and the following disclaimer in the documentation and/or other materials provided
 *       with the distribution.
 *     * Neither the names of the copyright holders nor the names of the University of New South Wales
 *       and the University of Waikato and its contributors may be used to endorse or promote products
 *       derived from this software without specific prior written permission.
 *   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
 *   INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
 *   PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDERS BE LIABLE FOR ANY
 *   DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
 *   LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 *   INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 *   OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN
 *   IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
import { pcgHashCpu, pcgHashToUnitCpu } from '../pcg-hash/pcg-hash';

export const SOBOL_OWEN_DIRECTIONS: readonly (readonly number[])[] = [
  // dimension 1 (Joe-Kuo d = 2)
  [0x80000000, 0xc0000000, 0xa0000000, 0xf0000000, 0x88000000, 0xcc000000, 0xaa000000, 0xff000000, 0x80800000, 0xc0c00000, 0xa0a00000, 0xf0f00000, 0x88880000, 0xcccc0000, 0xaaaa0000, 0xffff0000, 0x80008000, 0xc000c000, 0xa000a000, 0xf000f000, 0x88008800, 0xcc00cc00, 0xaa00aa00, 0xff00ff00, 0x80808080, 0xc0c0c0c0, 0xa0a0a0a0, 0xf0f0f0f0, 0x88888888, 0xcccccccc, 0xaaaaaaaa, 0xffffffff],
  // dimension 2 (Joe-Kuo d = 3)
  [0x80000000, 0xc0000000, 0x60000000, 0x90000000, 0xe8000000, 0x5c000000, 0x8e000000, 0xc5000000, 0x68800000, 0x9cc00000, 0xee600000, 0x55900000, 0x80680000, 0xc09c0000, 0x60ee0000, 0x90550000, 0xe8808000, 0x5cc0c000, 0x8e606000, 0xc5909000, 0x6868e800, 0x9c9c5c00, 0xeeee8e00, 0x5555c500, 0x8000e880, 0xc0005cc0, 0x60008e60, 0x9000c590, 0xe8006868, 0x5c009c9c, 0x8e00eeee, 0xc5005555],
  // dimension 3 (Joe-Kuo d = 4)
  [0x80000000, 0xc0000000, 0x20000000, 0x50000000, 0xf8000000, 0x74000000, 0xa2000000, 0x93000000, 0xd8800000, 0x25400000, 0x59e00000, 0xe6d00000, 0x78080000, 0xb40c0000, 0x82020000, 0xc3050000, 0x208f8000, 0x51474000, 0xfbea2000, 0x75d93000, 0xa0858800, 0x914e5400, 0xdbe79e00, 0x25db6d00, 0x58800080, 0xe54000c0, 0x79e00020, 0xb6d00050, 0x800800f8, 0xc00c0074, 0x200200a2, 0x50050093],
];

function checkU32(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new RangeError(`owen-scrambled-sobol: ${field} must be an integer from 0 to 4294967295, got ${String(value)}`);
  }
}

function reverseBits(value: number): number {
  let x = value >>> 0;
  x = ((x >>> 1) & 0x55555555) | ((x & 0x55555555) << 1);
  x = ((x >>> 2) & 0x33333333) | ((x & 0x33333333) << 2);
  x = ((x >>> 4) & 0x0f0f0f0f) | ((x & 0x0f0f0f0f) << 4);
  x = ((x >>> 8) & 0x00ff00ff) | ((x & 0x00ff00ff) << 8);
  return ((x >>> 16) | (x << 16)) >>> 0;
}

/** Swap the children of each input prefix, from the root down. */
export function sobolOwenScrambleCpu(value: number, key: number): number {
  let node = 1;
  let result = value;
  for (let bit = 0x80000000; bit; bit >>>= 1) {
    if (pcgHashCpu((key ^ node) >>> 0) >>> 31) result ^= bit;
    node = 2 * node + Number((value & bit) !== 0);
  }
  return result >>> 0;
}

/** `sobolOwenSobol(index, dimension)`: the unscrambled value, dimension 0..3; larger dimensions clamp to 3. */
export function sobolOwenSobolCpu(index: number, dimension: number): number {
  if (dimension === 0) return reverseBits(index);
  const V = SOBOL_OWEN_DIRECTIONS[Math.min(dimension, 3) - 1]!;
  let x = 0;
  for (let j = 0, bits = index >>> 0; bits !== 0; j += 1, bits >>>= 1) if (bits & 1) x ^= V[j]!;
  return x >>> 0;
}

/** `sobolOwenHashCombine(seed, value)` = pcgHash(seed ^ pcgHash(value)). */
export function sobolOwenHashCombineCpu(seed: number, value: number): number {
  return pcgHashCpu((seed ^ pcgHashCpu(value >>> 0)) >>> 0);
}

/** `sobolOwenPlainBits(index, dimension)`: any dimension before its values are scrambled. */
export function sobolOwenPlainBitsCpu(index: number, dimension: number): number {
  checkU32(index, 'index');
  checkU32(dimension, 'dimension');
  const group = dimension >>> 2;
  // A fixed upper triangular basis per group, independent of the value key.
  let selector = index;
  if (group !== 0) {
    const tag = pcgHashCpu(Math.imul(group, 8091) >>> 0);
    for (let bits = index; bits; bits &= bits - 1) {
      const j = 31 - Math.clz32(bits & -bits);
      selector ^= pcgHashCpu((tag ^ j) >>> 0) & (2 ** j - 1);
    }
  }
  return sobolOwenSobolCpu(selector >>> 0, dimension & 3);
}

/** `sobolOwenBits(index, dimension, seed)`: 32 bits of sample `index`, any dimension. */
export function sobolOwenBitsCpu(index: number, dimension: number, seed = 0): number {
  checkU32(seed, 'seed');
  return sobolOwenScrambleCpu(sobolOwenPlainBitsCpu(index, dimension), sobolOwenHashCombineCpu(seed, dimension));
}

/** `sobolOwen(index, dimension, seed)`: a float in [0, 1). */
export function sobolOwenCpu(index: number, dimension: number, seed = 0): number {
  return pcgHashToUnitCpu(sobolOwenBitsCpu(index, dimension, seed));
}

/** `sobolOwen2d(index, seed)`. */
export function sobolOwen2dCpu(index: number, seed = 0): [number, number] {
  return [sobolOwenCpu(index, 0, seed), sobolOwenCpu(index, 1, seed)];
}

/** Four consecutive coordinates for one path decision. */
export function sobolOwenGroupCpu(index: number, group: number, seed = 0): [number, number, number, number] {
  if (!Number.isInteger(group) || group < 0 || group >= 2 ** 30) {
    throw new RangeError('owen-scrambled-sobol: group must be an integer from 0 to 1073741823');
  }
  const axis = (d: number) => sobolOwenCpu(index, 4 * group + d, seed);
  return [axis(0), axis(1), axis(2), axis(3)];
}

/** `sobolOwen4d(index, seed)`. */
export function sobolOwen4dCpu(index: number, seed = 0): [number, number, number, number] {
  return sobolOwenGroupCpu(index, 0, seed);
}
