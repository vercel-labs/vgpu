// Simplex noise in 2D, 3D and 4D, with the analytic gradient in 3D, from Perlin's design in
// US6867776B2 ("Standard for perlin noise", expired 2022-01-08): the input is skewed onto a lattice of
// simplices (triangles, tetrahedra, 5-cells), and each of the n + 1 corners of the simplex holding the
// point adds a radial kernel (r^2 - |d|^2)^4 times a linear gradient g . d. Cheaper than gradient noise
// in 3D and 4D (n + 1 corners instead of 2^n) and without its axis-aligned look. Pure module: functions
// only, no bindings.
//
// Choices of this item (the patent leaves radius and amplitude to tune per dimension): r^2 = 0.5, at
// which the noise is continuous; amplitudes 99, 76 and 62, which keep it inside [-1, 1]; gradients:
// eight unit vectors off the axes in 2D, Perlin's sixteen cube-edge vectors in 3D, the 32 hypercube
// edge midpoints in 4D; the lattice hash is nested `pcgHash` (pcg-hash), integer only, with the seed hashed
// before it meets a coordinate (so a seed is another field, not a translated copy of seed 0).
import { pcgHash } from "../pcg-hash/pcg-hash.wgsl";

const SIMPLEX_RADIUS2: f32 = 0.5;
// Skew F = (sqrt(n + 1) - 1) / n and unskew G = (1 - 1 / sqrt(n + 1)) / n.
const SIMPLEX_F2: f32 = 0.36602540378443865;
const SIMPLEX_G2: f32 = 0.21132486540518713;
const SIMPLEX_F3: f32 = 0.3333333333333333;
const SIMPLEX_G3: f32 = 0.16666666666666666;
const SIMPLEX_F4: f32 = 0.30901699437494745;
const SIMPLEX_G4: f32 = 0.1381966011250105;

var<private> SIMPLEX_GRADIENTS_3D: array<vec3f, 16> = array<vec3f, 16>(
  vec3f(1.0, 1.0, 0.0), vec3f(-1.0, 1.0, 0.0), vec3f(1.0, -1.0, 0.0), vec3f(-1.0, -1.0, 0.0),
  vec3f(1.0, 0.0, 1.0), vec3f(-1.0, 0.0, 1.0), vec3f(1.0, 0.0, -1.0), vec3f(-1.0, 0.0, -1.0),
  vec3f(0.0, 1.0, 1.0), vec3f(0.0, -1.0, 1.0), vec3f(0.0, 1.0, -1.0), vec3f(0.0, -1.0, -1.0),
  vec3f(1.0, 1.0, 0.0), vec3f(-1.0, 1.0, 0.0), vec3f(0.0, -1.0, 1.0), vec3f(0.0, -1.0, -1.0),
);

// Lattice hashes: pcgHash(... pcgHash(pcgHash(i + pcgHash(seed)) + j) ... ) on the two's-complement bits.
export fn simplexHash2(cell: vec2i, seed: u32) -> u32 {
  let c = bitcast<vec2u>(cell);
  return pcgHash(pcgHash(c.x + pcgHash(seed)) + c.y);
}

export fn simplexHash3(cell: vec3i, seed: u32) -> u32 {
  let c = bitcast<vec3u>(cell);
  return pcgHash(pcgHash(pcgHash(c.x + pcgHash(seed)) + c.y) + c.z);
}

export fn simplexHash4(cell: vec4i, seed: u32) -> u32 {
  let c = bitcast<vec4u>(cell);
  return pcgHash(pcgHash(pcgHash(pcgHash(c.x + pcgHash(seed)) + c.y) + c.z) + c.w);
}

// The eight 2D gradients: unit vectors at angles (2k + 1) * 22.5 degrees.
var<private> SIMPLEX_GRADIENTS_2D: array<vec2f, 8> = array<vec2f, 8>(
  vec2f(0.9238795325112867, 0.3826834323650898), vec2f(0.38268343236508984, 0.9238795325112867),
  vec2f(-0.3826834323650897, 0.9238795325112867), vec2f(-0.9238795325112867, 0.3826834323650899),
  vec2f(-0.9238795325112868, -0.38268343236508967), vec2f(-0.38268343236509034, -0.9238795325112865),
  vec2f(0.38268343236509, -0.9238795325112866), vec2f(0.9238795325112865, -0.3826834323650904),
);

export fn simplexGradient2(hash: u32) -> vec2f {
  return SIMPLEX_GRADIENTS_2D[hash & 7u];
}

export fn simplexGradient3(hash: u32) -> vec3f {
  return SIMPLEX_GRADIENTS_3D[hash & 15u];
}

// 4D gradient k of 32: component k / 8 is 0, the other three are +-1 by the bits of k % 8.
export fn simplexGradient4(hash: u32) -> vec4f {
  let k = hash & 31u;
  let zero = k >> 3u;
  var g = vec4f(0.0);
  var bit = 0u;
  for (var axis = 0u; axis < 4u; axis += 1u) {
    if (axis == zero) { continue; }
    g[axis] = select(1.0, -1.0, ((k >> bit) & 1u) == 1u);
    bit += 1u;
  }
  return g;
}

// The kernel weight (r^2 - |d|^2) of a corner at squared distance d2, clamped at 0; raised to the fourth
// power by the callers. Edit SIMPLEX_RADIUS2 with care: above 0.5 the noise is no longer continuous.
export fn simplexFalloff(d2: f32) -> f32 {
  return max(SIMPLEX_RADIUS2 - d2, 0.0);
}

export fn simplexNoise2(p: vec2f, seed: u32) -> f32 {
  let cell = floor(p + (p.x + p.y) * SIMPLEX_F2);
  let d0 = p - cell + (cell.x + cell.y) * SIMPLEX_G2;
  // The middle corner steps along the axis with the larger offset (x on a tie).
  let first = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x >= d0.y);
  let d1 = d0 - first + SIMPLEX_G2;
  let d2 = d0 - 1.0 + 2.0 * SIMPLEX_G2;
  let c = vec2i(cell);
  let t0 = simplexFalloff(dot(d0, d0));
  let t1 = simplexFalloff(dot(d1, d1));
  let t2 = simplexFalloff(dot(d2, d2));
  var sum = t0 * t0 * t0 * t0 * dot(simplexGradient2(simplexHash2(c, seed)), d0);
  sum += t1 * t1 * t1 * t1 * dot(simplexGradient2(simplexHash2(c + vec2i(first), seed)), d1);
  sum += t2 * t2 * t2 * t2 * dot(simplexGradient2(simplexHash2(c + vec2i(1, 1), seed)), d2);
  return 99.0 * sum;
}

// The corners of the tetrahedron holding a point at offset d0 from its cell: steps 1 and 2 (0 or 1 per axis),
// in decreasing order of the offsets, a tie going to the lower axis.
export fn simplexSteps3(d0: vec3f) -> array<vec3f, 2> {
  let rank = vec3f(
    f32(d0.y > d0.x) + f32(d0.z > d0.x),
    f32(d0.x >= d0.y) + f32(d0.z > d0.y),
    f32(d0.x >= d0.z) + f32(d0.y >= d0.z),
  );
  return array<vec3f, 2>(select(vec3f(0.0), vec3f(1.0), rank < vec3f(1.0)), select(vec3f(0.0), vec3f(1.0), rank < vec3f(2.0)));
}

// Simplex noise at p and its analytic gradient: xyz = d noise / d p, w = the noise. Each corner adds
// t^4 (g . d) to the noise and t^4 g - 8 t^3 (g . d) d to the gradient, with t = max(r^2 - |d|^2, 0).
export fn simplexNoise3Gradient(p: vec3f, seed: u32) -> vec4f {
  let cell = floor(p + (p.x + p.y + p.z) * SIMPLEX_F3);
  let d0 = p - cell + (cell.x + cell.y + cell.z) * SIMPLEX_G3;
  let steps = simplexSteps3(d0);
  let c = vec3i(cell);
  var result = vec4f(0.0);
  for (var k = 0u; k < 4u; k += 1u) {
    var step = vec3f(f32(k == 3u));
    if (k == 1u) { step = steps[0]; }
    if (k == 2u) { step = steps[1]; }
    let d = d0 - step + f32(k) * SIMPLEX_G3;
    let t = simplexFalloff(dot(d, d));
    let g = simplexGradient3(simplexHash3(c + vec3i(step), seed));
    let gd = dot(g, d);
    let t2 = t * t;
    result += vec4f(t2 * t2 * g - 8.0 * t2 * t * gd * d, t2 * t2 * gd);
  }
  return 76.0 * result;
}

export fn simplexNoise3(p: vec3f, seed: u32) -> f32 {
  let cell = floor(p + (p.x + p.y + p.z) * SIMPLEX_F3);
  let d0 = p - cell + (cell.x + cell.y + cell.z) * SIMPLEX_G3;
  let steps = simplexSteps3(d0);
  let c = vec3i(cell);
  let d1 = d0 - steps[0] + SIMPLEX_G3;
  let d2 = d0 - steps[1] + 2.0 * SIMPLEX_G3;
  let d3 = d0 - 1.0 + 3.0 * SIMPLEX_G3;
  let t0 = simplexFalloff(dot(d0, d0));
  let t1 = simplexFalloff(dot(d1, d1));
  let t2 = simplexFalloff(dot(d2, d2));
  let t3 = simplexFalloff(dot(d3, d3));
  var sum = t0 * t0 * t0 * t0 * dot(simplexGradient3(simplexHash3(c, seed)), d0);
  sum += t1 * t1 * t1 * t1 * dot(simplexGradient3(simplexHash3(c + vec3i(steps[0]), seed)), d1);
  sum += t2 * t2 * t2 * t2 * dot(simplexGradient3(simplexHash3(c + vec3i(steps[1]), seed)), d2);
  sum += t3 * t3 * t3 * t3 * dot(simplexGradient3(simplexHash3(c + vec3i(1), seed)), d3);
  return 76.0 * sum;
}

export fn simplexNoise4(p: vec4f, seed: u32) -> f32 {
  let cell = floor(p + (p.x + p.y + p.z + p.w) * SIMPLEX_F4);
  let d0 = p - cell + (cell.x + cell.y + cell.z + cell.w) * SIMPLEX_G4;
  // Rank of each axis among the offsets (0 = largest), a tie going to the lower axis.
  let rank = vec4f(
    f32(d0.y > d0.x) + f32(d0.z > d0.x) + f32(d0.w > d0.x),
    f32(d0.x >= d0.y) + f32(d0.z > d0.y) + f32(d0.w > d0.y),
    f32(d0.x >= d0.z) + f32(d0.y >= d0.z) + f32(d0.w > d0.z),
    f32(d0.x >= d0.w) + f32(d0.y >= d0.w) + f32(d0.z >= d0.w),
  );
  let c = vec4i(cell);
  var sum = 0.0;
  for (var k = 0u; k < 5u; k += 1u) {
    let step = select(vec4f(0.0), vec4f(1.0), rank < vec4f(f32(k)));
    let d = d0 - step + f32(k) * SIMPLEX_G4;
    let t = simplexFalloff(dot(d, d));
    let t2 = t * t;
    sum += t2 * t2 * dot(simplexGradient4(simplexHash4(c + vec4i(step), seed)), d);
  }
  return 62.0 * sum;
}
