// Four explicit loads keep this preview independent of float32 filtering support.
export fn momentShadowSample(image: texture_2d<f32>, uv: vec2f, mip: i32) -> vec4f {
  let level = clamp(mip, 0, i32(textureNumLevels(image)) - 1);
  let size = vec2i(textureDimensions(image, level));
  let pos = clamp(uv * vec2f(size) - 0.5, vec2f(0), vec2f(size - 1));
  let lo = clamp(vec2i(floor(pos)), vec2i(0), size - 1);
  let hi = min(lo + 1, size - 1);
  let w = fract(pos);
  let top = mix(textureLoad(image, lo, level), textureLoad(image, vec2i(hi.x, lo.y), level), w.x);
  let bottom = mix(textureLoad(image, vec2i(lo.x, hi.y), level), textureLoad(image, hi, level), w.x);
  return mix(top, bottom, w.y);
}

export fn momentShadowEncode(z: f32) -> vec4f {
  let x = saturate(z);
  let xx = x * x;
  return vec4f(x, xx, x * xx, xx * xx);
}

// Hamburger 4MSM (Peters and Klein, Algorithm 3). Return the complement of G.
export fn momentShadow(m: vec4f, receiver: f32) -> f32 {
  let t = saturate(receiver);
  let b = mix(m, vec4f(0.5), 0.000002);
  let v = b.y - b.x * b.x;
  let delta = t - b.x;
  // Degenerate distribution or ill-conditioned solve: use the two-moment upper bound.
  var fallback = 1.0;
  if (delta > 0.0) {
    fallback = max(0.0, v) / max(1e-20, max(0.0, v) + delta * delta);
  }
  if (v <= 1e-8) { return fallback; }

  // Eliminate the mean, then factor the 2x2 covariance block as LDL transpose.
  let covariance = b.z - b.x * b.y;
  let lower = covariance / v;
  // Roots are invariant under scaling. Multiply the solve by its final pivot
  // so a two-depth footprint (rank two) keeps both roots even at zero pivot.
  let pivot = max(0.0, b.w - b.y * b.y - lower * covariance);
  let q = t * t - b.y - lower * delta;
  let l = pivot * delta / v - lower * q;
  let k = pivot - l * b.x - q * b.y;
  let discriminant = l * l - 4.0 * q * k;
  if (abs(q) <= 1e-8 * pivot || discriminant <= 0.0) { return fallback; }

  // Avoid cancellation for a small root: obtain it from the product of roots.
  let u = -0.5 * (l + select(-1.0, 1.0, l >= 0.0) * sqrt(discriminant));
  let a = min(u / q, k / u);
  let c = max(u / q, k / u);
  if (min(abs(t - a), abs(t - c)) < 1e-7 || c <= a) { return fallback; }
  if (t <= a) { return 1.0; }
  if (t <= c) {
    let mass = (t * c - b.x * (t + c) + b.y) / ((c - a) * (t - a));
    return saturate(1.0 - mass);
  }
  return saturate((a * c - b.x * (a + c) + b.y) / ((t - a) * (t - c)));
}
