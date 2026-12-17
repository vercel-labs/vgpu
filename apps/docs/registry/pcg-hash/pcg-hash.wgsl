// Integer hashes for per-pixel and per-thread randomness: the same bits on every GPU, because they use
// only u32 multiplies, adds, shifts and xors (which wrap modulo 2^32 in WGSL). From Jarzynski and Olano,
// "Hash Functions for GPU Rendering", JCGT 9(3), 2020: `pcgHash` is their `pcg` (O'Neill's PCG: one
// LCG step and its RXS-M-XS output permutation), `pcgHash2d` their `pcg2d`, `pcgHash3d` and
// `pcgHash4d` their `pcg3d` and `pcg4d`. Pure module: functions only, no bindings.
//
// Choose by how many numbers go in: one (an index) `pcgHash`; a pixel `pcgHash2d`; a pixel and a
// frame `pcgHash3d`; a pixel, a frame and a sample `pcgHash4d`. Every output bit depends on every
// input bit. Turn a hash into a float in [0, 1) with `pcgHashToUnit`. Hashes are not counters: to draw
// several numbers per pixel, hash once and use the components, or feed a hash back in.
//
// Notices: the hashes reproduce published code. Keep this block with them.
//
// pcgHash is the RXS-M-XS output function with the default 32-bit multiplier and increment of PCG for C
// (https://github.com/imneme/pcg-c, include/pcg_variants.h), licensed Apache-2.0 OR MIT and used here
// under the MIT license:
//   Copyright 2014-2019 Melissa O'Neill <oneill@pcg-random.org>, and the PCG Project contributors.
// pcgHash2d, pcgHash3d and pcgHash4d are pcg2d, pcg3d and pcg4d of https://github.com/markjarzynski/PCG3D,
// MIT license:
//   Copyright 2020 Mark Jarzynski & Marc Olano
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
// associated documentation files (the "Software"), to deal in the Software without restriction,
// including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
// and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
// subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
// LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
// WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
// SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

// One u32 to one u32: one multiply-add, a data-dependent shift, two xorshifts and a multiply.
export fn pcgHash(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

// Two u32 to two u32 (a pixel): two rounds of multiply-add mixing, each followed by a xorshift.
export fn pcgHash2d(input: vec2u) -> vec2u {
  var v = input * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> vec2u(16u));
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v = v ^ (v >> vec2u(16u));
  return v;
}

// Three u32 to three u32: each component adds the product of the other two, twice, with a xorshift
// between the rounds.
export fn pcgHash3d(input: vec3u) -> vec3u {
  var v = input * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v;
}

// Four u32 to four u32, like `pcgHash3d` with a fourth lane.
export fn pcgHash4d(input: vec4u) -> vec4u {
  var v = input * 1664525u + 1013904223u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  v = v ^ (v >> vec4u(16u));
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  return v;
}

// A hash to a float in [0, 1): its top 24 bits over 2^24. Exact (every result is a float), never 1.0,
// 2^24 evenly spaced values.
export fn pcgHashToUnit(hash: u32) -> f32 {
  return f32(hash >> 8u) * (1.0 / 16777216.0);
}
