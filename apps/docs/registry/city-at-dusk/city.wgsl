export struct View {
  eye: vec3f, focal: f32, forward: vec3f, travel: f32,
  right: vec3f, up: vec3f, size: vec2f,
}
export struct Lot { origin: vec4f, scale: vec4f }
export fn project(view: View, point: vec3f) -> vec4f {
  let d = point-view.eye;
  let z = dot(view.forward,d);
  return vec4f(vec2f(dot(d,view.right),dot(d,view.up))*2.0*view.focal/view.size,z-0.5,z);
}
export fn corner(lot: Lot, i: u32) -> u32 { return u32(lot.origin.w)*32u+i; }
