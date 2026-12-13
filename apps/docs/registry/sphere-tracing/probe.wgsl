import { sphereTracingStart, sphereTracingStep, SphereTracingOptions, SphereTracingState } from "./sphere-tracing.wgsl";
import { sdfOperatorsSphere, sdfOperatorsNormalTetra } from "../sdf-operators/sdf-operators.wgsl";

fn field(p: vec3f) -> f32 { return sdfOperatorsSphere(p, 1.0); }

fn trace(origin: vec3f, direction: vec3f, options: SphereTracingOptions) -> SphereTracingState {
  var state = sphereTracingStart(options);
  while (!state.done) {
    state = sphereTracingStep(state, options, field(origin + direction * state.t));
  }
  return state;
}

@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  if (f.y >= 3.0) {
    let options = SphereTracingOptions(0.0, 8.0, 0.15, 0.0, 1.0, 2u);
    let ray = vec3f(0, 0, select(1.0, -1.0, f.x > 1.0));
    let hit = trace(vec3f(0, 0, 1.125), ray, options);
    return vec4f(hit.t, f32(hit.steps), select(0.0, 1.0, hit.hit), 0);
  }
  let o = vec3f(floor(f.x) / 64.0,0,3);
  let d = vec3f(0,0,-1);
  let settings = SphereTracingOptions(select(0.0,2.5,f.y>1.0),6.0,0.0001,select(0.0,0.01,f.y>2.0),1.25,128u);
  let h = trace(o,d,settings);
  let p = o + d * h.t;
  let e = vec2f(0.01, -0.01);
  let n = sdfOperatorsNormalTetra(vec4f(field(p + e.xxx), field(p + e.xyy),
                                        field(p + e.yxy), field(p + e.yyx)));
  return vec4f(h.t,f32(h.steps),select(0.0,1.0,h.hit),n.x);
}
