// Pixel keys affect coordinate values only. Use the same sample counter and dimension
// layout at every pixel; reserve a different group of four dimensions for each path decision.
//
// The direction numbers below are rows d = 2, 3, 4 of new-joe-kuo-6.21201 by S. Joe and F. Y. Kuo,
// expanded to 32 bits with their recurrence; dimension 0 is the radical inverse (reverseBits).
//   Copyright (c) 2008, Frances Y. Kuo and Stephen Joe
//   All rights reserved.
//   Redistribution and use in source and binary forms, with or without modification, are permitted
//   provided that the following conditions are met:
//     * Redistributions of source code must retain the above copyright notice, this list of conditions
//       and the following disclaimer.
//     * Redistributions in binary form must reproduce the above copyright notice, this list of
//       conditions and the following disclaimer in the documentation and/or other materials provided
//       with the distribution.
//     * Neither the names of the copyright holders nor the names of the University of New South Wales
//       and the University of Waikato and its contributors may be used to endorse or promote products
//       derived from this software without specific prior written permission.
//   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
//   INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
//   PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDERS BE LIABLE FOR ANY
//   DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
//   LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
//   INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
//   OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN
//   IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
import { pcgHash, pcgHashToUnit } from "../pcg-hash/pcg-hash.wgsl";

var<private> SOBOL_OWEN_DIRECTIONS: array<u32, 96> = array<u32, 96>(
  // dimension 1 (Joe-Kuo d = 2)
  0x80000000u, 0xc0000000u, 0xa0000000u, 0xf0000000u, 0x88000000u, 0xcc000000u, 0xaa000000u, 0xff000000u,
  0x80800000u, 0xc0c00000u, 0xa0a00000u, 0xf0f00000u, 0x88880000u, 0xcccc0000u, 0xaaaa0000u, 0xffff0000u,
  0x80008000u, 0xc000c000u, 0xa000a000u, 0xf000f000u, 0x88008800u, 0xcc00cc00u, 0xaa00aa00u, 0xff00ff00u,
  0x80808080u, 0xc0c0c0c0u, 0xa0a0a0a0u, 0xf0f0f0f0u, 0x88888888u, 0xccccccccu, 0xaaaaaaaau, 0xffffffffu,
  // dimension 2 (Joe-Kuo d = 3)
  0x80000000u, 0xc0000000u, 0x60000000u, 0x90000000u, 0xe8000000u, 0x5c000000u, 0x8e000000u, 0xc5000000u,
  0x68800000u, 0x9cc00000u, 0xee600000u, 0x55900000u, 0x80680000u, 0xc09c0000u, 0x60ee0000u, 0x90550000u,
  0xe8808000u, 0x5cc0c000u, 0x8e606000u, 0xc5909000u, 0x6868e800u, 0x9c9c5c00u, 0xeeee8e00u, 0x5555c500u,
  0x8000e880u, 0xc0005cc0u, 0x60008e60u, 0x9000c590u, 0xe8006868u, 0x5c009c9cu, 0x8e00eeeeu, 0xc5005555u,
  // dimension 3 (Joe-Kuo d = 4)
  0x80000000u, 0xc0000000u, 0x20000000u, 0x50000000u, 0xf8000000u, 0x74000000u, 0xa2000000u, 0x93000000u,
  0xd8800000u, 0x25400000u, 0x59e00000u, 0xe6d00000u, 0x78080000u, 0xb40c0000u, 0x82020000u, 0xc3050000u,
  0x208f8000u, 0x51474000u, 0xfbea2000u, 0x75d93000u, 0xa0858800u, 0x914e5400u, 0xdbe79e00u, 0x25db6d00u,
  0x58800080u, 0xe54000c0u, 0x79e00020u, 0xb6d00050u, 0x800800f8u, 0xc00c0074u, 0x200200a2u, 0x50050093u,
);

// Binary Owen tree. Node 1 is the root. A node swaps its two children according to
// one hash bit; the input digit (not the swapped digit) selects the next node.
export fn sobolOwenScramble(value: u32, key: u32) -> u32 {
  var node = 1u;
  var result = value;
  for (var bit = 0x80000000u; bit != 0u; bit >>= 1u) {
    if ((pcgHash(key ^ node) >> 31u) != 0u) { result ^= bit; }
    node = 2u * node + select(0u, 1u, (value & bit) != 0u);
  }
  return result;
}

// The unscrambled Sobol value of `index` in dimension 0..3, as 32 bits (natural order, not Gray code).
// Larger dimensions clamp to 3: use sobolOwenBits for any dimension.
export fn sobolOwenSobol(index: u32, dimension: u32) -> u32 {
  if (dimension == 0u) {
    return reverseBits(index);
  }
  let base = (min(dimension, 3u) - 1u) * 32u;
  var x = 0u;
  var bits = index;
  var j = 0u;
  loop {
    if (bits == 0u) { break; }
    if ((bits & 1u) == 1u) { x ^= SOBOL_OWEN_DIRECTIONS[base + j]; }
    bits >>= 1u;
    j += 1u;
  }
  return x;
}

export fn sobolOwenHashCombine(seed: u32, value: u32) -> u32 {
  return pcgHash(seed ^ pcgHash(value));
}

// Each group after the first uses a fixed change of basis shared by all pixels.
// Column j gains a subset of earlier columns. The diagonal stays one, so this
// preserves every power-of-two net. Accumulate column selectors before lookup.
fn sobolBasis(index: u32, group: u32) -> u32 {
  if (group == 0u) { return index; }
  // Odd stride chosen for pairwise projection ranks in the first ten dimensions.
  let tag = pcgHash(group * 8091u);
  var selector = index;
  for (var bits = index; bits != 0u; bits &= bits - 1u) {
    let j = countTrailingZeros(bits);
    selector ^= pcgHash(tag ^ j) & ((1u << j) - 1u);
  }
  return selector;
}

// Any dimension before its values are scrambled. XOR it onto a scrambled value to
// step one point set through a second counter without paying for a second tree.
export fn sobolOwenPlainBits(index: u32, dimension: u32) -> u32 {
  return sobolOwenSobol(sobolBasis(index, dimension >> 2u), dimension & 3u);
}

export fn sobolOwenBits(index: u32, dimension: u32, seed: u32) -> u32 {
  return sobolOwenScramble(sobolOwenPlainBits(index, dimension), sobolOwenHashCombine(seed, dimension));
}

export fn sobolOwen(index: u32, dimension: u32, seed: u32) -> f32 {
  return pcgHashToUnit(sobolOwenBits(index, dimension, seed));
}

export fn sobolOwen2d(index: u32, seed: u32) -> vec2f {
  return vec2f(sobolOwen(index, 0u, seed), sobolOwen(index, 1u, seed));
}

// group is a path dimension (0 = camera), never a pixel key.
export fn sobolOwenGroup(index: u32, group: u32, seed: u32) -> vec4f {
  let selector = sobolBasis(index, group);
  var point: vec4f;
  for (var d = 0u; d < 4u; d++) {
    let key = sobolOwenHashCombine(seed, 4u * group + d);
    point[d] = pcgHashToUnit(sobolOwenScramble(sobolOwenSobol(selector, d), key));
  }
  return point;
}

export fn sobolOwen4d(index: u32, seed: u32) -> vec4f {
  return sobolOwenGroup(index, 0u, seed);
}
