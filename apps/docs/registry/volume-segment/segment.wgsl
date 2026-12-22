// xyz = accumulated linear radiance, w = remaining transmittance (not opacity).
export fn volumeSegmentStart() -> vec4f {
  return vec4f(0.0, 0.0, 0.0, 1.0);
}

// Append a homogeneous slab behind front. Source is radiance per unit distance.
export fn volumeSegmentStep(front: vec4f, source: vec3f, extinction: f32, distance: f32) -> vec4f {
  let d = max(distance, 0.0);
  let tau = max(extinction, 0.0) * d;
  let transmission = exp(-tau);
  // The integral tends to d at zero extinction. Avoid subtracting nearly equal floats.
  var weight = d;
  if (tau < 0.01) {
    weight = d * (1.0 - tau * (0.5 - tau / 6.0));
  } else {
    weight = (1.0 - transmission) / extinction;
  }
  return vec4f(front.rgb + front.w * source * weight, front.w * transmission);
}
