export struct View {
  eye: vec3f, focal: f32, forward: vec3f, travel: f32,
  right: vec3f, time: f32, up: vec3f, shutter: f32, size: vec2f, skyOnly: u32,
}
export struct Lot { origin: vec4f, scale: vec4f, movement: vec4f }
export fn viewProjection(view: View) -> mat4x4f {
  let r = view.right*(2.0*view.focal/view.size.x);
  let u = view.up*(2.0*view.focal/view.size.y);
  let f = view.forward;
  return transpose(mat4x4f(vec4f(r,-dot(r,view.eye)),vec4f(u,-dot(u,view.eye)),
    vec4f(f,-dot(f,view.eye)-0.5),vec4f(f,-dot(f,view.eye))));
}
export fn project(view: View, point: vec3f) -> vec4f {
  let d = point-view.eye;
  let z = dot(view.forward,d);
  return vec4f(vec2f(dot(d,view.right),dot(d,view.up))*2.0*view.focal/view.size,z-0.5,z);
}
export fn cityOrigin(lot: Lot, seconds: f32) -> vec3f {
  var p = lot.origin.xyz;
  if (lot.movement.z!=0.0) { p.z = fract((p.z + seconds*lot.movement.z+3000.0)/3584.0)*3584.0-3000.0; }
  return p;
}
export fn cityRotate(v: vec3f, axis: vec2f) -> vec3f {
  return vec3f(v.x*axis.x+v.z*axis.y,v.y,v.z*axis.x-v.x*axis.y);
}
// Unit occluder and shadow hull. The vertex index selects one of six cube faces.
export fn cityHull(i:u32) -> vec3f {
  let corners = array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1));
  let f = i/6u;
  let p = vec3f(corners[i%6u],select(-1.0,1.0,(f&1u)==1u));
  return select(select(p,p.zxy,f>=2u),p.yzx,f>=4u);
}
