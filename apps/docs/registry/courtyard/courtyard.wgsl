export struct CourtyardView {
  eye: vec3f, focal: f32,
  right: vec3f, width: f32,
  up: vec3f, height: f32,
  forward: vec3f, mode: f32,
  lightRight: vec3f, moments: f32,
  lightUp: vec3f, dusk: f32,
  sun: vec3f, pad: f32,
}

// Orthographic 16 m square, positive depth increasing away from the light.
export fn courtyardLight(view: CourtyardView, p: vec3f) -> vec3f {
  let q = p - vec3f(0, 1.6, 0);
  return vec3f(dot(q,view.lightRight)/8.0, dot(q,view.lightUp)/8.0, 0.5 - dot(q,view.sun)/24.0);
}
