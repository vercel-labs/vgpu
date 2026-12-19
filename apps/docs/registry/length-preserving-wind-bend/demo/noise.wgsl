export fn grain(p: vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
export fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let u = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(grain(i), grain(i+vec2f(1,0)), u.x),
             mix(grain(i+vec2f(0,1)), grain(i+1.0), u.x), u.y);
}
