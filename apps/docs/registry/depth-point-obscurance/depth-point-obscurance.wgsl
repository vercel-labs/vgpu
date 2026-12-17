// Ambient obscurance from point samples of one full-resolution linear depth image. Pure module:
// functions and a struct, no bindings and no entry point.
//
// Pixel indices start at the top left. Camera space has +Y up and looks down -Z. Depth is the positive
// axial distance d = -z in metres; zero marks sky.
//
//   P        = ((pixel + 0.5 - size / 2) (1, -1) d / focal, -d)
//   n        = normalize(dP/dy x dP/dx), each difference taken towards the neighbour nearer in depth
//   phase    = ((o + 0.5) / 16, ((7 o + 3) mod 16 + 0.5) / 16), o the 4 x 4 ordered index of the pixel
//   tap i    = (i + phase.y) / taps (cos a, sin a), a = 2 pi phase.x + 2.399963 i   (unit disc)
//   pixel i  = floor(pixel + 0.5 + (radius focal / d) tap i), read at full resolution
//   term(v)  = max(0, v.n - bias d) / |v| (15 / 8) (1 - |v|^2 / radius^2)^2 for 0 < |v| < radius, v = Q - P
//   A        = max(0, 1 - strength sum(term) / taps)^contrast
//
// Every tap reads the depth image the caller supplies; nothing here builds or reads reduced copies of it.

// `taps` is the number of points read per pixel: 12 by default, more for a smoother result.
export struct DepthPointObscuranceSettings { focal: f32, radius: f32, bias: f32, strength: f32, contrast: f32, taps: u32 }

// Camera-space position of a pixel at positive axial depth d.
export fn depthPointObscurancePosition(pixel: vec2f, size: vec2f, d: f32, focal: f32) -> vec3f {
  return vec3f((pixel + 0.5 - size * 0.5) * vec2f(1.0, -1.0) * (d / focal), -d);
}

// How much the surface point at offset v from the shaded point closes its sky: the cosine between v and
// the normal n, less the bias, faded to zero at the radius by a window whose mean over the taps' radii
// is one. Zero below the tangent plane.
export fn depthPointObscuranceTerm(v: vec3f, n: vec3f, d: f32, radius: f32, bias: f32) -> f32 {
  let r2 = dot(v, v);
  let t2 = r2 / (radius * radius);
  if (r2 <= 0.0 || t2 >= 1.0) { return 0.0; }
  let window = 1.875 * (1.0 - t2) * (1.0 - t2);
  return max(0.0, dot(v, n) - bias * d) * inverseSqrt(r2) * window;
}

// Turn (x) and radial shift (y) of the tap pattern for this pixel, each in [0, 1), from the 4 x 4 ordered
// index: the sixteen pixels of any 4 x 4 block hold sixteen turns and sixteen shifts once each.
export fn depthPointObscurancePhase(pixel: vec2i) -> vec2f {
  let y = pixel.y & 3;
  let v = (pixel.x & 3) ^ y;
  let index = ((v & 1) << 3u) | ((y & 1) << 2u) | (v & 2) | ((y & 2) >> 1u);
  return (vec2f(f32(index), f32((7 * index + 3) & 15)) + 0.5) / 16.0;
}

// Tap i of `taps` on the unit disc: radii in equal steps, so near points are sampled more densely, and
// golden-angle steps, turned and shifted by the pixel's phase.
export fn depthPointObscuranceTap(i: i32, taps: i32, phase: vec2f) -> vec2f {
  let angle = 6.283185307179586 * phase.x + 2.399963229728653 * f32(i);
  return (f32(i) + phase.y) / f32(taps) * vec2f(cos(angle), sin(angle));
}

// Weight of a neighbour whose depth differs by delta, for filters that must not cross depth edges.
export fn depthPointObscuranceWeight(delta: f32, edge: f32) -> f32 {
  return saturate(1.0 - abs(delta) / edge);
}

fn depthPointObscuranceTangent(depths: texture_2d<f32>, focal: f32, p: vec2i, size: vec2i, axis: vec2i, centre: vec3f, d: f32) -> vec3f {
  let before = p - axis;
  let after = p + axis;
  let hasBefore = all(before >= vec2i(0));
  let hasAfter = all(after < size);
  let a = textureLoad(depths, max(before, vec2i(0)), 0).r;
  let b = textureLoad(depths, min(after, size - 1), 0).r;
  let back = !hasAfter || (hasBefore && abs(a - d) < abs(b - d));
  let q = depthPointObscurancePosition(vec2f(select(after, before, back)), vec2f(size), select(b, a, back), focal);
  return select(q - centre, centre - q, back);
}

// Camera-space normal at pixel p from depth differences, facing the camera.
export fn depthPointObscuranceNormal(depths: texture_2d<f32>, p: vec2i, centre: vec3f, focal: f32) -> vec3f {
  let size = vec2i(textureDimensions(depths));
  let d = -centre.z;
  let dx = depthPointObscuranceTangent(depths, focal, p, size, vec2i(1, 0), centre, d);
  let dy = depthPointObscuranceTangent(depths, focal, p, size, vec2i(0, 1), centre, d);
  let normal = cross(dy, dx);
  if (dot(normal, normal) == 0.0) { return vec3f(0, 0, 1); }
  return normalize(normal);
}

// x = unfiltered visibility in [0, 1], y = the pixel's depth (zero for sky, with visibility one).
export fn depthPointObscuranceEstimate(p: vec2i, settings: DepthPointObscuranceSettings, depths: texture_2d<f32>) -> vec2f {
  let size = vec2i(textureDimensions(depths));
  let d = textureLoad(depths, p, 0).r;
  if (d <= 0.0) { return vec2f(1, 0); }
  let centre = depthPointObscurancePosition(vec2f(p), vec2f(size), d, settings.focal);
  let n = depthPointObscuranceNormal(depths, p, centre, settings.focal);
  let reach = settings.radius * settings.focal / d;
  let phase = depthPointObscurancePhase(p);
  let taps = i32(settings.taps);
  var sum = 0.0;
  for (var i = 0; i < taps; i++) {
    let q = vec2i(floor(vec2f(p) + 0.5 + reach * depthPointObscuranceTap(i, taps, phase)));
    if (any(q < vec2i(0)) || any(q >= size)) { continue; }
    let z = textureLoad(depths, q, 0).r;
    if (z > 0.0) {
      let point = depthPointObscurancePosition(vec2f(q), vec2f(size), z, settings.focal);
      sum += depthPointObscuranceTerm(point - centre, n, d, settings.radius, settings.bias);
    }
  }
  let visibility = saturate(1.0 - settings.strength * sum / f32(taps));
  return vec2f(pow(visibility, settings.contrast), d);
}
