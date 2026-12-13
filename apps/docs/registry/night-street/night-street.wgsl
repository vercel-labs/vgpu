// Static surfaces in metres. Value noise is sampled in world space so the
// interference in the road stays anchored while the camera moves.
fn streetHash(v: vec2f) -> f32 {
  var p = fract(v.xyx*vec3f(0.1031,0.1030,0.0973));
  p += dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
export fn streetNoise(p: vec2f) -> f32 {
  let q = floor(p);
  let f = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(streetHash(q),streetHash(q+vec2f(1,0)),f.x),
    mix(streetHash(q+vec2f(0,1)),streetHash(q+1.0),f.x),f.y);
}

// Local orthographic approximations of the two principal downward pools.
// Both caster and receiver use the same axes and positive axial metres.
export fn streetLampOrigin(index: u32) -> vec3f {
  return select(vec3f(-2.5,2.49,-7.2),vec3f(2.69,4.46,-5.2),index == 1u);
}
export fn streetLampSpace(p: vec3f, index: u32) -> vec3f {
  let d = normalize(select(vec3f(0.08,-1,0.31),vec3f(-0.31,-1,-0.42),index == 1u));
  let x = normalize(cross(vec3f(0,0,1),d));
  let rel = p-streetLampOrigin(index);
  return vec3f(dot(rel,x),dot(rel,cross(d,x)),dot(rel,d));
}
