export fn virtualPipeLimit(f: vec4f, d: f32, dt: f32) -> vec4f {
  let demand = dt * dot(f,vec4f(1));
  if (demand <= d) { return f; }
  return f * (d / demand);
}

export fn virtualPipeExchange(slope: f32, speed: f32, sediment: f32, dt: f32) -> f32 {
  let capacity = 0.5 * speed * slope / sqrt(1.0 + slope*slope);
  return dt * (capacity - sediment);
}

export fn virtualPipeShare(sediment: f32, water: f32, dt: f32) -> f32 {
  if (water <= 0.0) { return 0.0; }
  return sediment * dt / water;
}
