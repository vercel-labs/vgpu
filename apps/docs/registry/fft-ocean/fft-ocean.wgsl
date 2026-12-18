// FFT ocean sampling, after J. Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes
// 2001/2004 (https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf).
// Extracted from the surface shader of apps/docs/registry/examples/fft-ocean-surface. Pure primitive module:
// functions only; the entry shader declares the field texture, the sampler and the uniforms.
//
// `field` is the primitive's 256 x 256 rgba16float texture: xyz = unscaled displacement (X, Y, Z) of the
// patch, texel (x, z) = cell (x, z) of the field. `samp` must filter linearly and repeat in both
// directions; the patch tiles. A rest position p = (x, z) in metres maps to uv = p / patchSize, so
// the centre of texel (i, j) lies at p = ((i + 0.5), (j + 0.5)) * patchSize / 256, and p = (0, 0)
// falls on the corner shared by texels 255 and 0 (bilinear mean of the four).
//
// Scaled displacement: (-X * choppyScale, Y * heightScale, -Z * choppyScale); the displaced point
// is (p.x, 0, p.y) + scaled displacement. The minus signs make a positive choppyScale pull points
// towards the crests (sharp crests, wide troughs), as in Tessendorf's choppy waves; with +X, +Z
// the field of the copied passes spreads the crests and pinches the troughs instead.
//
// Normal and foam, from finite differences one texel (d = patchSize / 256 metres) apart, with
// C = scaled(p), Dx = scaled(p + (d, 0)), Dz = scaled(p + (0, d)):
//   tangentX = (d, 0, 0) + (Dx - C),  tangentZ = (0, 0, d) + (Dz - C)
//   normal   = normalize(cross(tangentZ, tangentX)), flipped to point up (y >= 0)
//   foam     = (1 + dDx/dx) (1 + dDz/dz) - (dDx/dz) (dDz/dx), with dDa/db = (Db - C).a / d
// `foam` is the Jacobian determinant of the horizontal map, unclamped: 1 on a flat sea, below 1
// where the choppy displacement compresses the surface (on the crests, for choppyScale > 0), at
// or below 0 where it folds over. The experience picks the threshold (the example blends foam in
// from 0.5 down to 0.175).

const FFT_OCEAN_N: f32 = 256.0;
// Footprint, in texels of a field, at which `fftOceanCascadesFade` starts to fade it and at which it is gone.
const FADE_START: f32 = 4.0;
const FADE_END: f32 = 32.0;

// Fill with `fftOceanSurfaceUniform(ocean, scale)` from fft-ocean.ts.
export struct FftOceanSurface {
  // Side of the square patch the field covers, in metres.
  patchSize: f32,
  // Multiplier of the height Y (34 in the example).
  heightScale: f32,
  // Multiplier of the horizontal displacement, applied as -X, -Z (14 by default; > 0 sharpens crests).
  choppyScale: f32,
  _pad: f32,
}

export struct FftOceanSample {
  // Displaced point, in metres: (p.x, 0, p.y) + scaled displacement.
  position: vec3f,
  // Unit surface normal, y >= 0.
  normal: vec3f,
  // Jacobian of the horizontal displacement, unclamped (see the header).
  foam: f32,
}

fn fftOceanScaled(field: texture_2d<f32>, samp: sampler, surface: FftOceanSurface, uv: vec2f) -> vec3f {
  let d = textureSampleLevel(field, samp, uv, 0.0).xyz;
  return vec3f(-d.x * surface.choppyScale, d.y * surface.heightScale, -d.z * surface.choppyScale);
}

// Scaled displacement at the rest position `p` (metres, xz plane).
export fn fftOceanDisplacement(field: texture_2d<f32>, samp: sampler, surface: FftOceanSurface, p: vec2f) -> vec3f {
  return fftOceanScaled(field, samp, surface, p / surface.patchSize);
}

// Displaced position, normal and foam factor at the rest position `p` (metres, xz plane).
export fn fftOceanSample(field: texture_2d<f32>, samp: sampler, surface: FftOceanSurface, p: vec2f) -> FftOceanSample {
  let uv = p / surface.patchSize;
  let e = 1.0 / FFT_OCEAN_N;
  let dwx = surface.patchSize / FFT_OCEAN_N;

  let dC = fftOceanScaled(field, samp, surface, uv);
  let dX = fftOceanScaled(field, samp, surface, uv + vec2f(e, 0.0));
  let dZ = fftOceanScaled(field, samp, surface, uv + vec2f(0.0, e));

  let tX = vec3f(dwx + (dX.x - dC.x), dX.y - dC.y, dX.z - dC.z);
  let tZ = vec3f(dZ.x - dC.x, dZ.y - dC.y, dwx + (dZ.z - dC.z));
  var n = normalize(cross(tZ, tX));
  if (n.y < 0.0) { n = -n; }

  let dDxdx = (dX.x - dC.x) / dwx;
  let dDzdz = (dZ.z - dC.z) / dwx;
  let dDxdz = (dZ.x - dC.x) / dwx;
  let dDzdx = (dX.z - dC.z) / dwx;

  var s: FftOceanSample;
  s.position = vec3f(p.x, 0.0, p.y) + dC;
  s.normal = n;
  s.foam = (1.0 + dDxdx) * (1.0 + dDzdz) - dDxdz * dDzdx;
  return s;
}

// --- Cascades -----------------------------------------------------------------------------------
// Three fields of different patch sizes (largest first), each carrying its own band of wave
// numbers (`createFftOceanCascades` in fft-ocean.ts), added together. Field i is sampled at
// uv = p / patchSizes[i] with the same signs as `fftOceanDisplacement`. All three patch sizes must
// be positive, also for a cascade whose weight is 0 (0 times a NaN sample is NaN).
//
// Normal and foam: each cascade's derivatives come from forward differences one of its own texels
// apart, d_i = patchSizes[i] / 256, and the derivatives are added:
//   tangentX = (1, 0, 0) + sum_i w_i (D_i(p + (d_i, 0)) - D_i(p)) / d_i
//   tangentZ = (0, 0, 1) + sum_i w_i (D_i(p + (0, d_i)) - D_i(p)) / d_i
//   normal   = normalize(cross(tangentZ, tangentX)), flipped to y >= 0
//   foam     = tangentX.x * tangentZ.z - tangentX.z * tangentZ.x
// With weights (1, 0, 0) this is `fftOceanSample` of field 0 divided through by d_0 (same normal
// and foam up to rounding). 9 texture samples per call, all `textureSampleLevel(..., 0.0)`, so the
// functions also run in a vertex shader.

// Fill with `fftOceanCascadesUniform(sea, { height, choppy, weights })` from fft-ocean.ts.
export struct FftOceanCascades {
  // Patch side of each field, metres, largest first.
  patchSizes: vec3f,
  // Multiplier of the height Y (34 in the example).
  heightScale: f32,
  // Weight of each field in `fftOceanCascadesDisplacement`: 1 = the cascade counts fully, 0 = not
  // at all. Default (1, 1, 0): the smallest field is too fine for a mesh.
  weights: vec3f,
  // Multiplier of the horizontal displacement, applied as -X, -Z (14 by default).
  choppyScale: f32,
}

fn fftOceanCascadeScaled(field: texture_2d<f32>, samp: sampler, sea: FftOceanCascades, uv: vec2f) -> vec3f {
  let d = textureSampleLevel(field, samp, uv, 0.0).xyz;
  return vec3f(-d.x * sea.choppyScale, d.y * sea.heightScale, -d.z * sea.choppyScale);
}

// Sum of the scaled displacements at the rest position `p` (metres, xz plane), weighted by
// `sea.weights`.
export fn fftOceanCascadesDisplacement(
  field0: texture_2d<f32>, field1: texture_2d<f32>, field2: texture_2d<f32>,
  samp: sampler, sea: FftOceanCascades, p: vec2f) -> vec3f {
  return sea.weights.x * fftOceanCascadeScaled(field0, samp, sea, p / sea.patchSizes.x)
       + sea.weights.y * fftOceanCascadeScaled(field1, samp, sea, p / sea.patchSizes.y)
       + sea.weights.z * fftOceanCascadeScaled(field2, samp, sea, p / sea.patchSizes.z);
}

// One cascade's contribution: weighted displacement at p and its weighted forward-difference
// derivatives along x and z (per metre), from three samples.
struct FftOceanCascadeTerm {
  c: vec3f,
  ddx: vec3f,
  ddz: vec3f,
}

fn fftOceanCascadeTerm(field: texture_2d<f32>, samp: sampler, sea: FftOceanCascades, patchSize: f32, w: f32, p: vec2f) -> FftOceanCascadeTerm {
  let uv = p / patchSize;
  let e = 1.0 / FFT_OCEAN_N;
  let d = patchSize / FFT_OCEAN_N;
  let dC = fftOceanCascadeScaled(field, samp, sea, uv);
  let dX = fftOceanCascadeScaled(field, samp, sea, uv + vec2f(e, 0.0));
  let dZ = fftOceanCascadeScaled(field, samp, sea, uv + vec2f(0.0, e));
  var t: FftOceanCascadeTerm;
  t.c = w * dC;
  t.ddx = w * ((dX - dC) / d);
  t.ddz = w * ((dZ - dC) / d);
  return t;
}

// Displaced position, normal and foam at the rest position `p` (metres, xz plane), from the three
// fields weighted by the `weights` argument; `sea.weights` is not used here, so a fragment shader
// can shade with other weights (for instance faded by `fftOceanCascadesFade`) than the vertex
// shader displaces with.
export fn fftOceanCascadesSample(
  field0: texture_2d<f32>, field1: texture_2d<f32>, field2: texture_2d<f32>,
  samp: sampler, sea: FftOceanCascades, weights: vec3f, p: vec2f) -> FftOceanSample {
  let t0 = fftOceanCascadeTerm(field0, samp, sea, sea.patchSizes.x, weights.x, p);
  let t1 = fftOceanCascadeTerm(field1, samp, sea, sea.patchSizes.y, weights.y, p);
  let t2 = fftOceanCascadeTerm(field2, samp, sea, sea.patchSizes.z, weights.z, p);

  let tX = vec3f(1.0, 0.0, 0.0) + t0.ddx + t1.ddx + t2.ddx;
  let tZ = vec3f(0.0, 0.0, 1.0) + t0.ddz + t1.ddz + t2.ddz;
  var n = normalize(cross(tZ, tX));
  if (n.y < 0.0) { n = -n; }

  var s: FftOceanSample;
  s.position = vec3f(p.x, 0.0, p.y) + t0.c + t1.c + t2.c;
  s.normal = n;
  s.foam = tX.x * tZ.z - tX.z * tZ.x;
  return s;
}

// Weight factor per cascade for a pixel (or mesh cell) that covers `footprint` metres of water,
// measured in texels of the field (patchSizes[i] / 256): 1 while it covers less than `start`
// texels, 0 from `end` texels, smoothstep between (start < end). Multiply the weights by it to drop
// fields too fine to be resolved. Use it for the two small fields only: field 0 holds waves up to
// 265 m, and dropping it whole once a pixel covers `end` of its texels (1 m each) flattens the swell
// far from the camera, so leave its weight alone: `vec3f(1.0, fade.yz)`.
export fn fftOceanCascadesFadeRange(sea: FftOceanCascades, footprint: f32, start: f32, end: f32) -> vec3f {
  return vec3f(1.0) - smoothstep(vec3f(start), vec3f(end), vec3f(footprint) / (sea.patchSizes / FFT_OCEAN_N));
}

// `fftOceanCascadesFadeRange` from 4 to 32 texels: a field is drawn in full while a pixel covers up
// to 4 of its texels and is gone at 32. A short fade (1 to 3) removes the glitter's fine structure
// early; a slow one keeps it and lets the noise it makes average out over the pixel.
export fn fftOceanCascadesFade(sea: FftOceanCascades, footprint: f32) -> vec3f {
  return fftOceanCascadesFadeRange(sea, footprint, FADE_START, FADE_END);
}

// Mean per-axis slope variance the shader no longer draws, given each field's variance
// and the fraction of full strength it is drawn at.
//   lost = sum_i variance[i] * (1 - clamp(weights[i], 0, 1)^2)
// `variance` is `fftOceanCascadesSlopeVariance(sea, { height })` from fft-ocean.ts: half the total
// slope variance E[(dY/dx)^2 + (dY/dz)^2] / 2 of each field's scaled height (times gain^2 when a
// field is drawn with an extra gain). `weights` is the fade of each field, 0..1, the factor its
// normals are drawn at (the `weights` argument of `fftOceanCascadesSample`), not `sea.weights`: a
// field drawn at fraction w keeps w^2 of its slope variance, the rest is lost (independent scales
// add their slope variances, Olano and Baker, "LEAN Mapping", 2010). Weights outside 0..1 are
// clamped, so the result is never negative for variance >= 0. Feed the result to
// `microfacetWaterFilteredRoughness` of microfacet-water.
export fn fftOceanCascadesLostVariance(variance: vec3f, weights: vec3f) -> f32 {
  let w = clamp(weights, vec3f(0.0), vec3f(1.0));
  return dot(variance, vec3f(1.0) - w * w);
}
