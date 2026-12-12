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
