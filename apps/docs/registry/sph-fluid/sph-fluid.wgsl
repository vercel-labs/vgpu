// Müller et al., 3D kernels. r is distance, delta is x_i - x_j, h > 0.
export fn sphPoly6(r: f32, h: f32) -> f32 {
  let q = r / h;
  let t = max(0.0, 1.0 - q*q);
  return (315.0 / (64.0 * 3.141592653589793)) * t*t*t / (h*h*h);
}

export fn sphSpikyGradient(delta: vec3f, h: f32) -> vec3f {
  let r = length(delta);
  if (r == 0.0 || r >= h) { return vec3f(0); }
  let t = 1.0 - r/h;
  return (-45.0 / 3.141592653589793) * t*t * (delta/r) / (h*h*h*h);
}

export fn sphViscosityLaplacian(r: f32, h: f32) -> f32 {
  return (45.0 / 3.141592653589793) * max(0.0, 1.0 - r/h) / (h*h*h*h*h);
}
