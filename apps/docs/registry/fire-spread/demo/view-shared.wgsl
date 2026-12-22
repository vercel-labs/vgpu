export struct View { eye: vec3f, focal: f32, right: vec3f, aspect: f32, up: vec3f, time: f32, forward: vec3f, pad: f32 }
export fn project(view: View, world: vec3f) -> vec4f {
  let d = world - view.eye;
  let depth = dot(d, view.forward);
  return vec4f(dot(d, view.right) * view.focal / view.aspect, dot(d, view.up) * view.focal, depth - 0.05, depth);
}
