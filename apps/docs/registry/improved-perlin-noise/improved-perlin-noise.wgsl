// Gradient noise of Perlin, "Improving Noise" (SIGGRAPH 2002): at each corner of the unit lattice cube
// around p, a gradient g from the paper's twelve cube-edge directions (padded to sixteen, as the paper
// does); the eight linear functions g . (p - corner) are interpolated by the quintic
// s(t) = 6t^5 - 15t^4 + 10t^3, whose first and second derivatives vanish at the cell faces, so the
// noise and its gradient are continuous. Pure module: functions only, no bindings.
//
// The lattice hash is integer only, so every GPU picks the same gradients: the paper's nesting
// P[P[P[i] + j] + k] with `pcgHash` (pcg-hash) in place of the permutation table P. The seed is hashed
// before it meets a coordinate, so each seed is another field, not a translated copy of seed 0.
// Values lie in [-1.0364, 1.0364] (the bound over every gradient choice) and are 0 on every lattice point. Scale p to set the feature size: one
// lattice cell is about one bump.
import { pcgHash } from "../pcg-hash/pcg-hash.wgsl";

// The paper's gradients, in its order, then its four padding vectors (a regular tetrahedron). Module-scope
// private, so it is set up once per invocation, not copied on every lookup.
var<private> PERLIN_GRADIENTS: array<vec3f, 16> = array<vec3f, 16>(
  vec3f(1.0, 1.0, 0.0), vec3f(-1.0, 1.0, 0.0), vec3f(1.0, -1.0, 0.0), vec3f(-1.0, -1.0, 0.0),
  vec3f(1.0, 0.0, 1.0), vec3f(-1.0, 0.0, 1.0), vec3f(1.0, 0.0, -1.0), vec3f(-1.0, 0.0, -1.0),
  vec3f(0.0, 1.0, 1.0), vec3f(0.0, -1.0, 1.0), vec3f(0.0, 1.0, -1.0), vec3f(0.0, -1.0, -1.0),
  vec3f(1.0, 1.0, 0.0), vec3f(-1.0, 1.0, 0.0), vec3f(0.0, -1.0, 1.0), vec3f(0.0, -1.0, -1.0),
);

// The hash of a lattice point: pcgHash(pcgHash(pcgHash(i + pcgHash(seed)) + j) + k) on the two's-complement
// bits. Hashing the seed first matters: with i + seed, seed s would be seed 0 moved s cells along x.
export fn perlinLatticeHash(cell: vec3i, seed: u32) -> u32 {
  let c = bitcast<vec3u>(cell);
  return pcgHash(pcgHash(pcgHash(c.x + pcgHash(seed)) + c.y) + c.z);
}

// The gradient at a lattice point: one of the sixteen, chosen by the low four bits of its hash.
export fn perlinGradientAt(cell: vec3i, seed: u32) -> vec3f {
  return PERLIN_GRADIENTS[perlinLatticeHash(cell, seed) & 15u];
}

// s(t) = 6t^5 - 15t^4 + 10t^3, per component.
export fn perlinFade(t: vec3f) -> vec3f {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

// s'(t) = 30 t^2 (t - 1)^2, per component.
export fn perlinFadeDerivative(t: vec3f) -> vec3f {
  return 30.0 * t * t * (t - 1.0) * (t - 1.0);
}

// The noise at p: the eight corner functions interpolated by the fade of the position in the cell.
export fn perlinNoise3(p: vec3f, seed: u32) -> f32 {
  let cell = vec3i(floor(p));
  let f = p - floor(p);
  let s = perlinFade(f);
  let n000 = dot(perlinGradientAt(cell, seed), f);
  let n100 = dot(perlinGradientAt(cell + vec3i(1, 0, 0), seed), f - vec3f(1.0, 0.0, 0.0));
  let n010 = dot(perlinGradientAt(cell + vec3i(0, 1, 0), seed), f - vec3f(0.0, 1.0, 0.0));
  let n110 = dot(perlinGradientAt(cell + vec3i(1, 1, 0), seed), f - vec3f(1.0, 1.0, 0.0));
  let n001 = dot(perlinGradientAt(cell + vec3i(0, 0, 1), seed), f - vec3f(0.0, 0.0, 1.0));
  let n101 = dot(perlinGradientAt(cell + vec3i(1, 0, 1), seed), f - vec3f(1.0, 0.0, 1.0));
  let n011 = dot(perlinGradientAt(cell + vec3i(0, 1, 1), seed), f - vec3f(0.0, 1.0, 1.0));
  let n111 = dot(perlinGradientAt(cell + vec3i(1, 1, 1), seed), f - vec3f(1.0, 1.0, 1.0));
  let x00 = mix(n000, n100, s.x);
  let x10 = mix(n010, n110, s.x);
  let x01 = mix(n001, n101, s.x);
  let x11 = mix(n011, n111, s.x);
  return mix(mix(x00, x10, s.y), mix(x01, x11, s.y), s.z);
}

// The noise on the plane z = 0: exactly perlinNoise3(vec3f(p, 0), seed), with the four corners that
// plane needs (the fade of z = 0 is 0).
export fn perlinNoise2(p: vec2f, seed: u32) -> f32 {
  let cell = vec3i(vec2i(floor(p)), 0);
  let f = vec3f(p - floor(p), 0.0);
  let s = perlinFade(f);
  let n00 = dot(perlinGradientAt(cell, seed), f);
  let n10 = dot(perlinGradientAt(cell + vec3i(1, 0, 0), seed), f - vec3f(1.0, 0.0, 0.0));
  let n01 = dot(perlinGradientAt(cell + vec3i(0, 1, 0), seed), f - vec3f(0.0, 1.0, 0.0));
  let n11 = dot(perlinGradientAt(cell + vec3i(1, 1, 0), seed), f - vec3f(1.0, 1.0, 0.0));
  return mix(mix(n00, n10, s.x), mix(n01, n11, s.x), s.y);
}

// The noise at p and its analytic gradient: xyz = d noise / d p, w = the noise (equal to perlinNoise3).
// Written as n = k0 + k1 u + k2 v + k3 w + k4 uv + k5 vw + k6 wu + k7 uvw with (u, v, w) the fade of the
// position in the cell; the gradient is the same blend of the corner gradients plus the fade
// derivatives times the partial derivatives of that polynomial.
export fn perlinNoise3Gradient(p: vec3f, seed: u32) -> vec4f {
  let cell = vec3i(floor(p));
  let f = p - floor(p);
  let s = perlinFade(f);
  let ds = perlinFadeDerivative(f);
  let g000 = perlinGradientAt(cell, seed);
  let g100 = perlinGradientAt(cell + vec3i(1, 0, 0), seed);
  let g010 = perlinGradientAt(cell + vec3i(0, 1, 0), seed);
  let g110 = perlinGradientAt(cell + vec3i(1, 1, 0), seed);
  let g001 = perlinGradientAt(cell + vec3i(0, 0, 1), seed);
  let g101 = perlinGradientAt(cell + vec3i(1, 0, 1), seed);
  let g011 = perlinGradientAt(cell + vec3i(0, 1, 1), seed);
  let g111 = perlinGradientAt(cell + vec3i(1, 1, 1), seed);
  let n000 = dot(g000, f);
  let n100 = dot(g100, f - vec3f(1.0, 0.0, 0.0));
  let n010 = dot(g010, f - vec3f(0.0, 1.0, 0.0));
  let n110 = dot(g110, f - vec3f(1.0, 1.0, 0.0));
  let n001 = dot(g001, f - vec3f(0.0, 0.0, 1.0));
  let n101 = dot(g101, f - vec3f(1.0, 0.0, 1.0));
  let n011 = dot(g011, f - vec3f(0.0, 1.0, 1.0));
  let n111 = dot(g111, f - vec3f(1.0, 1.0, 1.0));
  let k1 = n100 - n000;
  let k2 = n010 - n000;
  let k3 = n001 - n000;
  let k4 = n000 - n100 - n010 + n110;
  let k5 = n000 - n010 - n001 + n011;
  let k6 = n000 - n100 - n001 + n101;
  let k7 = -n000 + n100 + n010 - n110 + n001 - n101 - n011 + n111;
  let value = n000 + k1 * s.x + k2 * s.y + k3 * s.z + k4 * s.x * s.y + k5 * s.y * s.z + k6 * s.z * s.x + k7 * s.x * s.y * s.z;
  let blended = g000
    + s.x * (g100 - g000) + s.y * (g010 - g000) + s.z * (g001 - g000)
    + s.x * s.y * (g000 - g100 - g010 + g110)
    + s.y * s.z * (g000 - g010 - g001 + g011)
    + s.z * s.x * (g000 - g100 - g001 + g101)
    + s.x * s.y * s.z * (-g000 + g100 + g010 - g110 + g001 - g101 - g011 + g111);
  let polynomial = vec3f(
    k1 + k4 * s.y + k6 * s.z + k7 * s.y * s.z,
    k2 + k5 * s.z + k4 * s.x + k7 * s.z * s.x,
    k3 + k6 * s.x + k5 * s.y + k7 * s.x * s.y,
  );
  return vec4f(blended + ds * polynomial, value);
}

// A fractal sum: octave o (from 0) is perlinNoise3(p * lacunarity^o, seed + o) weighted by gain^o; the
// sum is divided by the weights, so it stays in [-1.0364, 1.0364]. Typical: 5 octaves, lacunarity 2, gain 0.5.
// `octaves` 0 returns 0.
export fn perlinFbm3(p: vec3f, seed: u32, octaves: u32, lacunarity: f32, gain: f32) -> f32 {
  var sum = 0.0;
  var weights = 0.0;
  var frequency = 1.0;
  var weight = 1.0;
  for (var o = 0u; o < octaves; o += 1u) {
    sum += weight * perlinNoise3(p * frequency, seed + o);
    weights += weight;
    frequency *= lacunarity;
    weight *= gain;
  }
  return select(0.0, sum / weights, weights > 0.0);
}
