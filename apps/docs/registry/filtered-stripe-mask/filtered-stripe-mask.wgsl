// Phase and full pixel width in cycles. A stripe occupies [k, k+duty).
export fn stripeMaskPoint(phase: f32, duty: f32) -> f32 {
  return select(0., 1., fract(phase) < duty);
}

export fn stripeMaskFootprint(phase: f32) -> f32 {
  return fwidth(phase);
}

export fn stripeMaskCoverage(phase: f32, duty: f32, width: f32) -> f32 {
  if (width <= 0. || duty <= 0. || duty >= 1.) { return stripeMaskPoint(phase, duty); }
  // Reduce the centre to one period. Work in local distances so small footprints
  // don't subtract two large, nearly equal cumulative integrals.
  let x = fract(phase);
  if (width < 1.) {
    let half = .5 * width;
    let here = max(0., min(half, duty - x) - max(-half, -x));
    let prev = max(0., min(half, (duty - 1.) - x) + half);
    let next = max(0., min(half, (1. - x) + duty) - (1. - x));
    return saturate((here + prev + next) / width);
  }
  // Remove whole periods from the left; the remainder can wrap once.
  let start = fract(x - width * .5);
  let rest = fract(width);
  let tail = clamp(duty - start, 0., rest);
  let head = clamp(start + rest - 1., 0., duty);
  return saturate((floor(width) * duty + tail + head) / width);
}

// A one-pixel box still has sidelobes. Retire contrast between four and
// two pixels per period so unresolved stripes cannot form a beat pattern.
export fn stripeMaskFiltered(phase: f32, duty: f32, width: f32) -> f32 {
  if (width >= .5) { return duty; }
  return mix(stripeMaskCoverage(phase,duty,width), duty, smoothstep(.25,.5,width));
}
