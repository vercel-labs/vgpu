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
