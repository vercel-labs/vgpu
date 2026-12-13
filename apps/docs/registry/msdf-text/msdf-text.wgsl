// Sample a linear (not sRGB) atlas. The middle channel rejects a single outlying distance.
export fn msdfMedian(s: vec3f) -> f32 {
  return max(min(s.r, s.g), min(max(s.r, s.g), s.b));
}

export fn msdfCoverage(s: vec3f, screenPxRange: f32) -> f32 {
  return saturate(0.5 + (msdfMedian(s) - 0.5) * max(1.0, screenPxRange));
}

// Fragment only. Euclidean derivative lengths avoid the orientation bias of
// fwidth on rotated text. Recompute at the interpolated UV for perspective.
export fn msdfScreenPxRange(uv: vec2f, atlasSize: vec2f, pxRange: f32) -> f32 {
  let dx = dpdx(uv) * atlasSize;
  let dy = dpdy(uv) * atlasSize;
  let footprint = vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y)));
  return max(1.0, dot(vec2f(0.5 * pxRange), 1.0 / max(footprint, vec2f(1e-6))));
}
