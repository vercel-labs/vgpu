export struct SuggestiveContourCurvature {
  u: vec3f, k1: f32,
  v: vec3f, k2: f32,
  derivative: vec4f,
}
export struct SuggestiveContourResult { derivative: f32, accepted: bool }

// Unit tangent direction in principal coordinates, followed by cot(theta).
fn suggestiveContourDirection(normal: vec3f, view: vec3f, c: SuggestiveContourCurvature) -> vec3f {
  let xy = vec2f(dot(view, c.u), dot(view, c.v));
  let r = length(xy);
  let z = dot(normal, view);
  if (r <= 1e-6 * abs(z)) { return vec3f(0); }
  return vec3f(xy, z) / r;
}

export fn suggestiveContourValue(normal: vec3f, view: vec3f, curvature: SuggestiveContourCurvature) -> f32 {
  let w = suggestiveContourDirection(normal, view, curvature).xy;
  return dot(w*w, vec2f(curvature.k1, curvature.k2));
}

// DeCarlo et al. 2004, Appendix C: use torsion before interpolation,
// not the substitution -tau^2 = K which only holds on the zero set.
export fn suggestiveContourTest(normal: vec3f, view: vec3f, curvature: SuggestiveContourCurvature, threshold: f32) -> SuggestiveContourResult {
  let w = suggestiveContourDirection(normal, view, curvature);
  let x = w.x;
  let y = w.y;
  let cubic = vec4f(x*x*x, 3*x*x*y, 3*x*y*y, y*y*y);
  let tau = (curvature.k1 - curvature.k2) * x * y;
  let d = dot(curvature.derivative, cubic) - 2*tau*tau*w.z;
  let passTest = w.z > 0 && d > max(0.0, threshold) * (1 + w.z*w.z);
  return SuggestiveContourResult(d, passTest);
}
