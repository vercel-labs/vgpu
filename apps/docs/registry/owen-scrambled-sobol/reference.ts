import { pcgReference } from '../pcg-hash/reference';

/** Independent BigInt construction of the direction columns and binary prefix tree.
 *
 * Direction numbers: rows d = 2, 3, 4 of the file new-joe-kuo-6.21201, under this licence:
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
const MASK = 0xffff_ffffn;

/** Rows of new-joe-kuo-6.21201: [s, a, m_1..m_s] for dimensions 2, 3, 4 (dimension 1 is the radical inverse). */
export const JOE_KUO_ROWS_REFERENCE: readonly (readonly number[])[] = [
  [1, 0, 1],
  [2, 1, 1, 3],
  [3, 1, 1, 3, 1],
];

/** The 32 direction numbers V_1..V_32 of a dimension (0 = radical inverse), as in Joe and Kuo's notes. */
export function directionsReference(dimension: number): bigint[] {
  if (dimension === 0) return Array.from({ length: 32 }, (_, j) => 1n << BigInt(31 - j));
  const [s, a, ...m] = JOE_KUO_ROWS_REFERENCE[dimension - 1]!;
  const V: bigint[] = [];
  for (let j = 1; j <= 32; j += 1) {
    if (j <= s!) {
      V.push(BigInt(m[j - 1]!) << BigInt(32 - j));
    } else {
      let v = V[j - s! - 1]! ^ (V[j - s! - 1]! >> BigInt(s!));
      for (let k = 1; k < s!; k += 1) {
        if ((a! >> (s! - 1 - k)) & 1) v ^= V[j - k - 1]!;
      }
      V.push(v & MASK);
    }
  }
  return V;
}

/** The Sobol value of `index` in a dimension, natural (not Gray code) order: XOR of V_j for each set bit j. */
export function sobolReference(index: number, dimension: number): number {
  const V = directionsReference(dimension);
  let x = 0n;
  for (let j = 0; j < 32; j += 1) if ((index >>> j) & 1) x ^= V[j]!;
  return Number(x);
}

// Heap numbering: root 1, children 2n and 2n+1. The input prefix selects a swap.
export function scrambleReference(value: number, key: number): number {
  let node = 1n;
  let result = 0n;
  for (let bit = 31n; bit >= 0n; bit--) {
    const digit = (BigInt(value) >> bit) & 1n;
    const swap = pcgReference(Number(node ^ BigInt(key))) >>> 31;
    result = 2n * result + (digit ^ BigInt(swap));
    node = 2n * node + digit;
  }
  return Number(result);
}

export function bitsReference(index: number, dimension: number, seed: number): number {
  const group = dimension >>> 2;
  const columns = directionsReference(dimension & 3);
  let value = 0n;
  for (let j = 0; j < 32; j++) {
    if (!((index >>> j) & 1)) continue;
    value ^= columns[j]!;
    if (!group) continue;
    const mask = pcgReference((pcgReference((group * 8091) >>> 0) ^ j) >>> 0);
    for (let k = 0; k < j; k++) if ((mask >>> k) & 1) value ^= columns[k]!;
  }
  return scrambleReference(Number(value), pcgReference((seed ^ pcgReference(dimension)) >>> 0));
}
