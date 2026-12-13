// Pixel indices start at the top left. Camera space has +Y up and looks down -Z.
export fn scalableAmbientPosition(pixel: vec2f, size: vec2f, d: f32, focal: f32) -> vec3f {
  return vec3f((pixel + 0.5 - size * 0.5) * vec2f(1.0, -1.0) * (d / focal), -d);
}

// Equation 1 for positive axial distance d = -zC. Only nearby point samples count.
export fn scalableAmbientContribution(v: vec3f, n: vec3f, d: f32, radius: f32, bias: f32) -> f32 {
  let r2 = dot(v, v);
  return select(0.0, max(0.0, dot(v, n) - d * bias) / (r2 + 0.0001), r2 <= radius * radius);
}

export fn scalableAmbientWeight(offset: f32, delta: f32, edge: f32) -> f32 {
  return exp(-offset * offset / 4.5) * saturate(1.0 - abs(delta) / edge);
}

export struct ScalableAmbientSettings { focal: f32, radius: f32, bias: f32, strength: f32, contrast: f32 }

export fn scalableAmbientTangent(depths: texture_2d<f32>, focal: f32, p: vec2i, size: vec2i, axis: vec2i, centre: vec3f) -> vec3f {
  let left = textureLoad(depths, max(p - axis, vec2i(0)), 0).r;
  let right = textureLoad(depths, min(p + axis, size - 1), 0).r;
  let backwards = abs(left + centre.z) < abs(right + centre.z);
  let side = select(1, -1, backwards);
  let point = scalableAmbientPosition(vec2f(p + axis * side), vec2f(size), select(right, left, backwards), focal);
  return (point - centre) * f32(side);
}

export fn scalableAmbientNormal(depths: texture_2d<f32>, p: vec2i, centre: vec3f, focal: f32) -> vec3f {
  let size = vec2i(textureDimensions(depths));
  let dx = scalableAmbientTangent(depths, focal, p, size, vec2i(1, 0), centre);
  let dy = scalableAmbientTangent(depths, focal, p, size, vec2i(0, 1), centre);
  let normal = cross(dy, dx);
  if (dot(normal, normal) == 0.0) { return vec3f(0, 0, 1); }
  return normalize(normal);
}

// Equation 9, q = 8 pixels, with three available reductions.
export fn scalableAmbientLevel(h: f32) -> i32 {
  if (h >= 64.0) { return 3; }
  if (h >= 32.0) { return 2; }
  return select(0, 1, h >= 16.0);
}

// xy = nearest pixel index, z = level. Pixel indices are zero based.
export fn scalableAmbientTap(i: i32, pixel: vec2i, reach: f32, phi: f32) -> vec3i {
  let alpha = (f32(i) + 0.5) / 9.0;
  let h = reach * alpha;
  let theta = phi + 43.98229715 * alpha;
  let tap = vec2i(floor(vec2f(pixel) + 0.5 + h * vec2f(cos(theta), sin(theta))));
  return vec3i(tap, scalableAmbientLevel(h));
}

export fn scalableAmbientEstimate(p: vec2i, settings: ScalableAmbientSettings,
    depths: texture_2d<f32>, halfDepth: texture_2d<f32>, quarterDepth: texture_2d<f32>, eighthDepth: texture_2d<f32>) -> vec2f {
  let size = vec2i(textureDimensions(depths));
  let d = textureLoad(depths, p, 0).r;
  if (d <= 0.0) { return vec2f(1, 0); }
  let centre = scalableAmbientPosition(vec2f(p), vec2f(size), d, settings.focal);
  let n = scalableAmbientNormal(depths, p, centre, settings.focal);
  let reach = settings.radius * settings.focal / d;
  let phi = f32((((30 * p.x) ^ p.y) + 10 * p.x * p.y) & 65535);
  var sum = 0.0;
  for (var i = 0; i < 9; i++) {
    let tap = scalableAmbientTap(i, p, reach, phi);
    if (any(tap.xy < vec2i(0)) || any(tap.xy >= size)) { continue; }
    var z: f32;
    switch tap.z {
      case 3: { z = textureLoad(eighthDepth, tap.xy / 8, 0).r; }
      case 2: { z = textureLoad(quarterDepth, tap.xy / 4, 0).r; }
      case 1: { z = textureLoad(halfDepth, tap.xy / 2, 0).r; }
      default: { z = textureLoad(depths, tap.xy, 0).r; }
    }
    if (z > 0.0) {
      let q = scalableAmbientPosition(vec2f(tap.xy), vec2f(size), z, settings.focal);
      sum += scalableAmbientContribution(q - centre, n, d, settings.radius, settings.bias);
    }
  }
  let visibility = saturate(1.0 - 2.0 * settings.strength * sum / 9.0);
  return vec2f(pow(visibility, settings.contrast), d);
}
