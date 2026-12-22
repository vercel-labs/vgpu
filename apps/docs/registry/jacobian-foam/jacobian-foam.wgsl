// Jacobian foam: where waves break, and a trail that fades for a few seconds afterwards.
// Pure primitive module: structs and functions only; the entry shader declares the textures, samplers and uniforms.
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
fn jacobianFoamHorizontal(field: texture_2d<f32>, samp: sampler, scale: vec3f, patchSize: f32, p: vec2f) -> vec2f {
  let t = textureSampleLevel(field, samp, p / patchSize, 0.0);
  return vec2f(scale.x * t.r, scale.z * t.b);
}

// Jacobian determinant of the horizontal map x -> x + D(x) at rest position p, by central
// differences d = texelMetres apart (texelMetres = patchSize / displacement width):
//   dDa/dx = (D(p + (d, 0)).a - D(p - (d, 0)).a) / (2 d),  dDa/dz = (D(p + (0, d)).a - D(p - (0, d)).a) / (2 d)
//   J = (1 + dDx/dx) (1 + dDz/dz) - (dDx/dz) (dDz/dx)
// 1 on a flat sea, below 1 where the surface is compressed, at or below 0 where it folds.
// Uses textureSampleLevel, so it is valid in a vertex shader and in non-uniform control flow.
export fn jacobianFoamJacobian(
  field: texture_2d<f32>, samp: sampler, scale: vec3f,
  patchSize: f32, texelMetres: f32, p: vec2f) -> f32 {
  let d = texelMetres;
  let xPlus = jacobianFoamHorizontal(field, samp, scale, patchSize, p + vec2f(d, 0.0));
  let xMinus = jacobianFoamHorizontal(field, samp, scale, patchSize, p - vec2f(d, 0.0));
  let zPlus = jacobianFoamHorizontal(field, samp, scale, patchSize, p + vec2f(0.0, d));
  let zMinus = jacobianFoamHorizontal(field, samp, scale, patchSize, p - vec2f(0.0, d));
  let dx = (xPlus - xMinus) / (2.0 * d); // (dDx/dx, dDz/dx)
  let dz = (zPlus - zMinus) / (2.0 * d); // (dDx/dz, dDz/dz)
  return (1.0 + dx.x) * (1.0 + dz.y) - dz.x * dx.y;
}

// Foam of this instant: 0 for J >= threshold, 1 for J <= threshold - softness, linear between.
// softness must be > 0.
export fn jacobianFoamCoverage(jacobian: f32, threshold: f32, softness: f32) -> f32 {
  return saturate((threshold - jacobian) / softness);
}

// One step of the trail: the previous foam decays by exp(-deltaSeconds / lifetime) (to 1/e after
// `lifetime` seconds) and never drops below this instant's coverage. deltaSeconds 0 keeps it.
export fn jacobianFoamFade(previous: f32, coverage: f32, deltaSeconds: f32, lifetime: f32) -> f32 {
  return max(coverage, previous * exp(-deltaSeconds / lifetime));
}

// (r, g) to store in the rg16float map: r a multiple of 1/1024, g = foam - r.
export fn jacobianFoamPack(foam: f32) -> vec2f {
  let r = floor(foam * 1024.0 + 0.5) / 1024.0;
  return vec2f(r, foam - r);
}

// The foam value of a texel (or of a filtered sample) of the map: r + g.
export fn jacobianFoamUnpack(texel: vec2f) -> f32 {
  return texel.x + texel.y;
}

// The foam amount, 0..1, at rest position p (metres): the same p given to fftOceanSample, not the
// displaced world position. `samp` must filter linearly and repeat (the item's `sampler`).
// Uses textureSampleLevel, so it is valid in a vertex shader and in non-uniform control flow.
export fn jacobianFoamSample(map: texture_2d<f32>, samp: sampler, patchSize: f32, p: vec2f) -> f32 {
  return jacobianFoamUnpack(textureSampleLevel(map, samp, p / patchSize, 0.0).rg);
}

// --- Lace: the density drawn as foam --------------------------------------------------------------
//
// This item's own design, tuned by eye in the realistic-ocean example, not a paper's model. The cell
// noise is S. Worley, "A Cellular Texture Basis Function", SIGGRAPH 1996.

// How the density is worn into lace. Fill it with `jacobianFoamLaceUniform` (32 bytes).
export struct JacobianFoamLace {
  // Unit direction the wind blows towards, world [x, z]: the lace is stretched along it.
  windDirection: vec2f,
  // Metres across one cell of the lace.
  cellSize: f32,
  // Length of a cell along the wind over its width across it (>= 1).
  stretch: f32,
  // Half-width of the erosion edge, in density units (> 0).
  softness: f32,
  _pad0: f32,
  _pad1: f32,
  _pad2: f32,
}

// Integer hash (pcg-style): identical on every GPU.
fn jacobianFoamPcg2(v: vec2u) -> vec2u {
  var q = v * 1664525u + 1013904223u;
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  return q;
}

// Two values in 0..1 for the integer cell c.
fn jacobianFoamHash2(c: vec2f) -> vec2f {
  return vec2f(jacobianFoamPcg2(bitcast<vec2u>(vec2i(c)))) * (1.0 / 4294967296.0);
}

// Value noise, 0..1, smooth between integer lattice points.
fn jacobianFoamNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = jacobianFoamHash2(i).x;
  let b = jacobianFoamHash2(i + vec2f(1.0, 0.0)).x;
  let c = jacobianFoamHash2(i + vec2f(0.0, 1.0)).x;
  let d = jacobianFoamHash2(i + vec2f(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Distances to the nearest and second-nearest feature point of a jittered grid (Worley 1996):
// 9 hashes.
fn jacobianFoamCells(p: vec2f) -> vec2f {
  let i = floor(p);
  let f = p - i;
  var f1 = 8.0;
  var f2 = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2f(f32(x), f32(y));
      let r = o + jacobianFoamHash2(i + o) - f;
      let d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return sqrt(vec2f(f1, f2));
}

// Visible foam, 0..1, from the density (0..1) `jacobianFoamSample` returns at rest position p (metres,
// the same p). The density erodes a lacy structure of cells and threads, so thin old foam keeps only
// threads and fresh dense foam is solid with holes. `footprint` is the metres of water one pixel
// covers; let it grow at grazing angles, e.g. sqrt(sqrt(pixel area) * long axis), so a pixel row that
// squeezes the cells counts as large. Once it covers a good part of a cell the structure fades to a
// lace of cells four times larger, then to its mean, so threads never shrink to single pixels.
// Cost: 3 cell lookups and 4 value-noise lookups near the camera, one more cell lookup far away.
export fn jacobianFoamLace(lace: JacobianFoamLace, density: f32, p: vec2f, footprint: f32) -> f32 {
  let size = lace.cellSize;
  let warp = vec2f(jacobianFoamNoise(p / (3.1 * size)), jacobianFoamNoise(p / (3.1 * size) + 17.3)) - 0.5;
  // Lace in wind axes, stretched along the wind: the trails behind a crest are streaks.
  let along = vec2f(dot(p, lace.windDirection), dot(p, vec2f(-lace.windDirection.y, lace.windDirection.x)));
  let q = along / (size * vec2f(lace.stretch, 1.0)) + 1.4 * warp;
  let big = jacobianFoamCells(q);
  let small = jacobianFoamCells(q * 2.1 + 5.1);
  // 0 at the centre of a cell (the dark holes of the lace), 1 towards its edges (the threads).
  let open = smoothstep(0.08, 0.62, big.x);
  let openSmall = smoothstep(0.1, 0.6, small.x);
  let blotch = jacobianFoamNoise(p / (2.2 * size));
  let structure = saturate(0.55 * open + 0.2 * openSmall + 0.45 * blotch - 0.1);
  // Density the point needs to show foam: low on threads, high inside cells.
  // Above 1 in the middle of cells, so even the densest foam keeps a few holes.
  let need = mix(1.15, 0.3, structure);
  let soft = lace.softness;
  let laceShown = smoothstep(need - soft, need + soft, density) * smoothstep(0.18, 0.4, density);
  // Thin foam lets the water through: opacity grows with the density above what the point needs.
  let laceOpacity = laceShown * (0.55 + 0.45 * smoothstep(need, need + 0.35, density));
  let resolved = 1.0 - smoothstep(0.1, 0.4, footprint / size);
  if (resolved >= 1.0) { return laceOpacity; }
  // Farther out the same erosion on cells four times larger, so a whitecap 50 to 200 m away still
  // breaks into streaks and holes instead of a solid sheet; past that, its mean.
  let coarse = 4.0 * size;
  let cq = along / (coarse * vec2f(lace.stretch, 1.0)) + 0.8 * warp;
  let coarseOpen = smoothstep(0.1, 0.7, jacobianFoamCells(cq).x);
  let coarseStructure = saturate(0.6 * coarseOpen + 0.5 * jacobianFoamNoise(p / (2.5 * coarse)) - 0.1);
  let coarseNeed = mix(1.5, 0.5, coarseStructure);
  // Thinner than the near lace: a far patch is a mix of foam and the water between its threads.
  let coarseLace = smoothstep(coarseNeed - 0.15, coarseNeed + 0.15, density) * smoothstep(0.18, 0.4, density)
    * (0.35 + 0.25 * coarseStructure);
  let mean = smoothstep(0.45, 1.0, density) * 0.4;
  let coarseResolved = 1.0 - smoothstep(0.1, 0.4, footprint / coarse);
  return mix(mix(mean, coarseLace, coarseResolved), laceOpacity, resolved);
}
