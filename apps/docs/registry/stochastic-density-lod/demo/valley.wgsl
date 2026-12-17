// Y up, +Z into the scene. The track ends at the mill, 43 m down the valley.
export fn track(z: f32) -> f32 {
  return 1.65 * sin(0.30 * z - 0.8) - 0.235 * z;
}

export fn sunDirection() -> vec3f { return normalize(vec3f(0.43, 0.21, 1.0)); }

// Moving patches of cloud shade, shared by the ground and ears.
export fn sunshine(p: vec2f, time: f32) -> f32 {
  let q = 0.42 * p.x + 0.68 * p.y - 0.32 * time;
  return 0.35 + 0.65 * smoothstep(-0.8, 0.75, sin(q + sin(p.y)) + 0.5 * cos(q * 1.7));
}
