// FFT ocean sampling, after J. Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes
// 2001/2004 (https://jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf).
// Extracted from the surface shader of apps/docs/examples/fft-ocean-surface. Pure util module:
// functions only; the entry shader declares the field texture, the sampler and the uniforms.
//
// `field` is the util's 256 x 256 rgba16float texture: xyz = unscaled displacement (X, Y, Z) of the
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
