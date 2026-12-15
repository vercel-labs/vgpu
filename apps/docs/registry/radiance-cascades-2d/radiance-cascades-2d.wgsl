// Empty RGB stays transparent even on targets that clear alpha to one.
export fn radianceCascades2dCoverage(lamp: vec4f, useAlpha: u32) -> f32 {
  if (!any(lamp.rgb > vec3f(0.0))) { return 0.0; }
  return select(1.0, clamp(lamp.a,0.0,1.0), useAlpha != 0u);
}

export fn radianceCascades2dMerge(near: vec4f, far: vec4f) -> vec4f {
  return vec4f(near.rgb + near.a * far.rgb, near.a * far.a);
}

export fn radianceCascades2dDirection(index: f32, count: f32) -> vec2f {
  let angle = (index + 0.5) * 6.28318530718 / count;
  return vec2f(cos(angle),sin(angle));
}

// Position in texel-centre coordinates, accounting for the shortened last
// segment when the physical probe was clamped to the final pixel centre.
export fn radianceCascades2dGrid(p: vec2f, size: vec2f, pitch: f32) -> vec2f {
  let last = ceil(size / pitch) - 0.5;
  let previous = last - 1.0;
  let span = clamp(size - 0.5 - previous * pitch, vec2f(0.5), vec2f(pitch));
  let tail = previous + (p - previous * pitch) / span;
  return clamp(select(p / pitch, tail, p > previous * pitch), vec2f(0.5), last);
}

export struct RadianceCascades2dMarch {
  t: f32,
  interval: vec4f,
}

export fn radianceCascades2dMarchStart(start: f32) -> RadianceCascades2dMarch {
  return RadianceCascades2dMarch(start, vec4f(0.0,0.0,0.0,1.0));
}

// The caller supplies the safe step in pixels and premultiplied (L,T).
// End the march when T reaches zero or the next t leaves the interval.
export fn radianceCascades2dMarchStep(state: RadianceCascades2dMarch, stepPx: f32, hit: vec4f) -> RadianceCascades2dMarch {
  return RadianceCascades2dMarch(state.t + max(0.5,stepPx), radianceCascades2dMerge(state.interval,hit));
}
