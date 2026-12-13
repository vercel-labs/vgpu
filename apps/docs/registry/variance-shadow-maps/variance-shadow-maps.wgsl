export fn varianceShadowEncode(z: f32) -> vec2f {
  return vec2f(z, z*z);
}

// Upper bound on visibility; the remap is an artistic control, not part of the bound.
export fn varianceShadow(moments: vec2f, receiver: f32, floorVariance: f32, bleed: f32) -> f32 {
  if (receiver <= moments.x) { return 1.0; }
  let variance = max(floorVariance, moments.y - moments.x * moments.x);
  let delta = receiver - moments.x;
  let p = variance / (variance + delta * delta);
  return saturate((p - bleed) / (1.0 - bleed));
}
