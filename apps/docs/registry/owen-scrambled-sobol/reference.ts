/**
 * The reference of `owen-scrambled-sobol`, test support only, written from Burley, "Practical Hash-based
 * Owen Scrambling" (JCGT 9(4), 2020), Listings 1 to 3, and from Joe and Kuo's notes on constructing
 * Sobol direction numbers (2008), in BigInt arithmetic modulo 2^32, not from the shader.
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

export function reverseBitsReference(x: number): number {
  let r = 0n;
  const v = BigInt(x >>> 0);
  for (let b = 0n; b < 32n; b += 1n) if ((v >> b) & 1n) r |= 1n << (31n - b);
  return Number(r);
}

/** Listing 1. */
export function laineKarrasReference(input: number, seed: number): number {
  let x = (BigInt(input) + BigInt(seed)) & MASK;
  for (const c of [0x6c50b47cn, 0xb82f1e52n, 0xc7afe638n, 0x8d22f6e6n]) x = (x ^ (x * c)) & MASK;
  return Number(x);
}

/** Listing 2. */
export function nestedUniformScrambleReference(x: number, seed: number): number {
  return reverseBitsReference(laineKarrasReference(reverseBitsReference(x), seed));
}

/** Listing 3, given the contract's hash_combine. Returns the four 32-bit values. */
export function shuffledScrambledSobol4dReference(index: number, seed: number, combine: (seed: number, i: number) => number): number[] {
  const shuffled = nestedUniformScrambleReference(index, seed);
  return [0, 1, 2, 3].map((i) => nestedUniformScrambleReference(sobolReference(shuffled, i), combine(seed, i)));
}
