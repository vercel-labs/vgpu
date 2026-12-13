import { sphereTracingScene } from "./access.wgsl";
import { sdfNormalTetra } from "../sdf-operators/sdf-operators.wgsl";

export struct SphereTraceOptions {
  near: f32, far: f32, epsilon: f32, cone: f32, relaxation: f32, maxSteps: u32,
}
export struct SphereTraceHit { t: f32, steps: u32, hit: bool }

export struct SphereTraceState {
  // previous is signed for the overlap test, but an absolute residual when refining.
  t: f32, safe: f32, previous: f32, factor: f32,
  steps: u32, refining: bool, done: bool, hit: bool,
}
export fn sphereTraceStart(options: SphereTraceOptions) -> SphereTraceState {
  return SphereTraceState(options.near, options.near, 0.0, options.relaxation, 0u, false, false, false);
}

// Feed one distance at state.t. On a speculative failure the next query is the safe endpoint.
export fn sphereTraceStep(state: SphereTraceState, options: SphereTraceOptions, field: f32) -> SphereTraceState {
  var s = state;
  s.steps++;
  let radius = abs(field);
  if (s.refining) {
    if (radius >= s.previous) { s.t = s.safe; }
    s.done = true;
    s.hit = true;
    return s;
  }
  if (s.t > s.safe && (radius <= s.t - s.safe || sign(s.previous) != sign(field))) {
    s.t = s.safe;
    s.factor = 1.0;
  } else {
    let endpoint = s.t + radius;
    if (radius <= max(options.epsilon, options.cone * s.t)) {
      if (s.steps < options.maxSteps && endpoint > s.t && endpoint <= options.far) {
        s.previous = radius;
        s.safe = s.t;
        s.t = endpoint;
        s.refining = true;
      } else {
        s.done = true;
        s.hit = true;
      }
      return s;
    }
    s.done = endpoint > options.far || endpoint == s.t;
    s.previous = field;
    s.safe = endpoint;
    s.t = min(options.far, s.t + s.factor * radius);
  }
  if (s.done || s.steps >= options.maxSteps) {
    s.done = true;
    s.t = options.far;
  }
  return s;
}

export fn sphereTrace(origin: vec3f, direction: vec3f, options: SphereTraceOptions) -> SphereTraceHit {
  var s = sphereTraceStart(options);
  while (!s.done) {
    s = sphereTraceStep(s, options, sphereTracingScene(origin + direction * s.t));
  }
  return SphereTraceHit(s.t, s.steps, s.hit);
}

export fn sphereTraceNormal(p: vec3f, epsilon: f32) -> vec3f {
  let e = vec2f(epsilon, -epsilon);
  return sdfNormalTetra(vec4f(sphereTracingScene(p + e.xxx), sphereTracingScene(p + e.xyy),
    sphereTracingScene(p + e.yxy), sphereTracingScene(p + e.yyx)));
}
