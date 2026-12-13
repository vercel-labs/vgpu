import { sdfShadowScene } from "./access.wgsl";

export struct SdfShadowOptions {
  near: f32, far: f32, width: f32, minStep: f32, maxSteps: u32,
}
export struct SdfShadowState {
  t: f32, previous: f32, ratio: f32, steps: u32, done: bool,
}
export fn sdfShadowStart(options: SdfShadowOptions) -> SdfShadowState {
  return SdfShadowState(options.near, 0.0, 1.0, 0u, false);
}

export fn sdfShadowStep(state: SdfShadowState, options: SdfShadowOptions, distance: f32) -> SdfShadowState {
  var ratio = distance / (state.t * options.width);
  // Only intersect balls separated by the previous radius, with their common
  // chord between the samples. A minimum step breaks that construction.
  if (state.previous >= options.minStep && distance > 0.0) {
    let y = 0.5 * distance * (distance / state.previous);
    if (y <= state.previous && state.t > y) {
      let chord = sqrt(max(0.0, (distance - y) * (distance + y)));
      let estimate = chord / ((state.t - y) * options.width);
      // Limit the dark bias where smooth casters differ from a point blocker.
      ratio = clamp(estimate, ratio - 0.015, ratio);
    }
  }
  let t = state.t + max(options.minStep, abs(distance));
  let steps = state.steps + 1u;
  let done = t > options.far || ratio <= -1.0 || steps >= options.maxSteps;
  return SdfShadowState(t, distance, min(state.ratio, ratio), steps, done);
}
export fn sdfShadowVisibility(state: SdfShadowState) -> f32 {
  return smoothstep(-1.0, 1.0, state.ratio);
}
export fn sdfSoftShadow(origin: vec3f, direction: vec3f, options: SdfShadowOptions) -> f32 {
  var state = sdfShadowStart(options);
  while (!state.done) {
    state = sdfShadowStep(state, options, sdfShadowScene(origin + direction * state.t));
  }
  return sdfShadowVisibility(state);
}

export fn sdfOcclusionSample(distance: f32, height: f32) -> f32 {
  return saturate(distance / height);
}
export fn sdfAmbientOcclusion(p: vec3f, normal: vec3f, radius: f32) -> f32 {
  var sum = 0.0;
  for (var i = 1; i <= 4; i++) {
    let height = radius * (0.25 * f32(i));
    sum += sdfOcclusionSample(sdfShadowScene(p + height * normal), height);
  }
  return 0.25 * sum;
}
