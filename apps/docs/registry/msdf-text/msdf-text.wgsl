// Sample a linear (not sRGB) atlas. The middle channel rejects a single outlying distance.
export fn msdfMedian(s: vec3f) -> f32 {
  return max(min(s.r, s.g), min(max(s.r, s.g), s.b));
}

export fn msdfCoverage(s: vec3f, screenPxRange: f32) -> f32 {
  return saturate(0.5 + (msdfMedian(s) - 0.5) * max(1.0, screenPxRange));
}
