export struct SdfSoftShadowsOptions {
  near: f32, far: f32, width: f32, minStep: f32, maxSteps: u32,
}
export struct SdfSoftShadowsState {
  // previous retains the last signed sample for callers inspecting the march.
  t: f32, previous: f32, ratio: f32, steps: u32, done: bool,
}
export fn sdfSoftShadowsStart(options: SdfSoftShadowsOptions) -> SdfSoftShadowsState {
  return SdfSoftShadowsState(options.near, 0.0, 1.0, 0u, false);
}

export fn sdfSoftShadowsStep(state: SdfSoftShadowsState, options: SdfSoftShadowsOptions, distance: f32) -> SdfSoftShadowsState {
  // Signed clearance also measures the inner penumbra. No chord correction:
  // consecutive samples need not refer to the same point on the caster.
  let ratio = distance / (state.t * options.width);
  let t = state.t + max(options.minStep, abs(distance));
  let steps = state.steps + 1u;
  let done = t > options.far || ratio <= -1.0 || steps >= options.maxSteps;
  return SdfSoftShadowsState(t, distance, min(state.ratio, ratio), steps, done);
}
export fn sdfSoftShadowsVisibility(state: SdfSoftShadowsState) -> f32 {
  return smoothstep(-1.0, 1.0, state.ratio);
}

export fn sdfSoftShadowsOcclusionSample(distance: f32, height: f32) -> f32 {
  return saturate(distance / height);
}
