import { sdfSoftShadowsStart, sdfSoftShadowsStep, sdfSoftShadowsVisibility,
         sdfSoftShadowsOcclusionSample, SdfSoftShadowsOptions } from "./sdf-soft-shadows.wgsl";
import { sdfOperatorsSphere } from "../sdf-operators/sdf-operators.wgsl";

fn field(p: vec3f) -> f32 {
  return sdfOperatorsSphere(p - vec3f(0, 2, 0), 1.0);
}

fn visibility(p: vec3f, n: vec3f, opt: SdfSoftShadowsOptions) -> f32 {
  var state = sdfSoftShadowsStart(opt);
  while (!state.done) {
    state = sdfSoftShadowsStep(state, opt, field(p + n * state.t));
  }
  return sdfSoftShadowsVisibility(state);
}

@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = vec3f(0.5+floor(f.x)/256.0,0,0);
  let n = vec3f(0,1,0);
  let a = visibility(p,n,SdfSoftShadowsOptions(0.002,8.0,0.04,0.004,256u));
  let b = visibility(p,n,SdfSoftShadowsOptions(0.002,8.0,0.15,0.02,32u));
  var ambient = 0.0;
  for (var i = 1; i <= 4; i++) {
    let h = 0.5 * f32(i);
    ambient += 0.25 * sdfSoftShadowsOcclusionSample(field(p + h * n), h);
  }
  return vec4f(a, b, ambient, 1);
}
