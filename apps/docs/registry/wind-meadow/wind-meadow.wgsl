export struct MeadowView {
  vp: mat4x4f,
  eye: vec3f, exposure: f32,
  forward: vec3f, time: f32,
  right: vec3f,
  up: vec3f,
  sun: vec3f,
}

export fn meadowGlow(dir: vec3f, sun: vec3f) -> vec3f {
  let r = length(dir - sun);
  return vec3f(1, 0.45, 0.11) * (0.55 * exp(-r * 6.0) + 2.8 * exp(-r * 37.0));
}
