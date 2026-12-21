export fn virtualPipeLimit(f: vec4f, d: f32, dt: f32) -> vec4f {
  let demand = dt * dot(f,vec4f(1));
  if (demand <= d) { return f; }
  return f * (d / demand);
}

// Mei et al. (10–12), with per-second rates. The optional depth ramp is
// our addition: for thin films use discharge / ramp depth instead of speed.
export fn virtualPipeExchange(slope: f32, speed: f32, sediment: f32, dt: f32, depth: f32,
    capacity: f32, dissolve: f32, deposit: f32, minTilt: f32, depthRamp: f32) -> f32 {
  let tilt = max(sin(minTilt), slope / sqrt(1.0 + slope*slope));
  var ramp = select(0.0,1.0,depth>0.0);
  if (depthRamp > 0.0) { ramp = saturate(depth / depthRamp); }
  let delta = capacity * speed * tilt * ramp - sediment;
  return dt * select(deposit,dissolve,delta>0.0) * delta;
}

export fn virtualPipeShare(sediment: f32, water: f32, dt: f32) -> f32 {
  if (water <= 0.0) { return 0.0; }
  return sediment * dt / water;
}
