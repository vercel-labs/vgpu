// Ocean foam: where waves break, and a trail that fades for a few seconds afterwards.
// Pure util module: functions only; the entry shader declares the textures, samplers and uniforms.
//
// Where foam appears: J. Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes 2001/2004,
// section 4.6 "Choppy waves" (https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf):
// the horizontal displacement folds the surface where the Jacobian determinant of x -> x + D(x)
// falls below zero. A threshold above zero starts the foam before the fold.
// How long it stays: this item's own design (an exponential fade kept in a texture), not a paper.
//
// Conventions: world y up, metres. Rest position p = (x, z); the patch covers `patchSize` metres
// and repeats; uv = p / patchSize. The displacement texture holds the unscaled displacement in
// rgb; `scale` multiplies it to metres, and the scaled horizontal displacement is
// D = (scale.x * r, scale.z * b): D.x along world x (texture u), D.z along world z (texture v).
// For fft-ocean pass scale = (-choppy, height, -choppy), the signs fftOceanDisplacement applies.
//
// The foam map is rg16float. A foam value f in 0..1 is stored as r = floor(f * 1024 + 0.5) / 1024
// (a multiple of 1/1024, exact in a half float) and g = f - r (|g| <= 1/2048), so a slow fade does
// not stall on half-float rounding. The foam is r + g, before and after linear filtering.

// D(p): the scaled horizontal displacement at rest position p (metres), level 0, through `samp`
// (linear, repeat). Returns (D.x, D.z).
fn oceanFoamHorizontal(field: texture_2d<f32>, samp: sampler, scale: vec3f, patchSize: f32, p: vec2f) -> vec2f {
  let t = textureSampleLevel(field, samp, p / patchSize, 0.0);
  return vec2f(scale.x * t.r, scale.z * t.b);
}

// Jacobian determinant of the horizontal map x -> x + D(x) at rest position p, by central
// differences d = texelMetres apart (texelMetres = patchSize / displacement width):
//   dDa/dx = (D(p + (d, 0)).a - D(p - (d, 0)).a) / (2 d),  dDa/dz = (D(p + (0, d)).a - D(p - (0, d)).a) / (2 d)
//   J = (1 + dDx/dx) (1 + dDz/dz) - (dDx/dz) (dDz/dx)
// 1 on a flat sea, below 1 where the surface is compressed, at or below 0 where it folds.
// Uses textureSampleLevel, so it is valid in a vertex shader and in non-uniform control flow.
export fn oceanFoamJacobian(
  field: texture_2d<f32>, samp: sampler, scale: vec3f,
  patchSize: f32, texelMetres: f32, p: vec2f) -> f32 {
  let d = texelMetres;
  let xPlus = oceanFoamHorizontal(field, samp, scale, patchSize, p + vec2f(d, 0.0));
  let xMinus = oceanFoamHorizontal(field, samp, scale, patchSize, p - vec2f(d, 0.0));
  let zPlus = oceanFoamHorizontal(field, samp, scale, patchSize, p + vec2f(0.0, d));
  let zMinus = oceanFoamHorizontal(field, samp, scale, patchSize, p - vec2f(0.0, d));
  let dx = (xPlus - xMinus) / (2.0 * d); // (dDx/dx, dDz/dx)
  let dz = (zPlus - zMinus) / (2.0 * d); // (dDx/dz, dDz/dz)
  return (1.0 + dx.x) * (1.0 + dz.y) - dz.x * dx.y;
}

// Foam of this instant: 0 for J >= threshold, 1 for J <= threshold - softness, linear between.
// softness must be > 0.
export fn oceanFoamCoverage(jacobian: f32, threshold: f32, softness: f32) -> f32 {
  return saturate((threshold - jacobian) / softness);
}

// One step of the trail: the previous foam decays by exp(-deltaSeconds / lifetime) (to 1/e after
// `lifetime` seconds) and never drops below this instant's coverage. deltaSeconds 0 keeps it.
export fn oceanFoamFade(previous: f32, coverage: f32, deltaSeconds: f32, lifetime: f32) -> f32 {
  return max(coverage, previous * exp(-deltaSeconds / lifetime));
}

// (r, g) to store in the rg16float map: r a multiple of 1/1024, g = foam - r.
export fn oceanFoamPack(foam: f32) -> vec2f {
  let r = floor(foam * 1024.0 + 0.5) / 1024.0;
  return vec2f(r, foam - r);
}

// The foam value of a texel (or of a filtered sample) of the map: r + g.
export fn oceanFoamUnpack(texel: vec2f) -> f32 {
  return texel.x + texel.y;
}

// The foam amount, 0..1, at rest position p (metres): the same p given to fftOceanSample, not the
// displaced world position. `samp` must filter linearly and repeat (the item's `sampler`).
// Uses textureSampleLevel, so it is valid in a vertex shader and in non-uniform control flow.
export fn oceanFoamSample(map: texture_2d<f32>, samp: sampler, patchSize: f32, p: vec2f) -> f32 {
  return oceanFoamUnpack(textureSampleLevel(map, samp, p / patchSize, 0.0).rg);
}
