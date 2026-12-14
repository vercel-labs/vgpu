export fn stableFluidsBilerp(a: vec4f,b: vec4f,c: vec4f,d: vec4f,t: vec2f) -> vec4f {
  return mix(mix(a,b,t.x),mix(c,d,t.x),t.y);
}
export fn stableFluidsDiffuse(rhs: vec2f,sum: vec2f,a: f32) -> vec2f {
  return (rhs+a*sum)/(1.0+4.0*a);
}
export fn stableFluidsDivergence(v: vec2f,left: vec2f,down: vec2f) -> f32 {
  return v.x-left.x+v.y-down.y;
}
export fn stableFluidsPressure(p: f32,sum: f32,div: f32) -> f32 {
  return mix(p,0.25*(sum-div),2.0/3.0);
}
export fn stableFluidsProject(v: vec2f,p: f32,right: f32,up: f32) -> vec2f {
  return v-vec2f(right-p,up-p);
}
export fn stableFluidsCurl(dx: vec2f,dy: vec2f) -> f32 { return dx.y-dy.x; }
export fn stableFluidsConfinement(gradient: vec2f,curl: f32) -> vec2f {
  // Squaring a tiny but nonzero gradient in normalize can underflow to zero.
  let scale = max(abs(gradient.x),abs(gradient.y));
  if (scale < 1.18e-38) { return vec2f(0); }
  let n = normalize(gradient/scale);
  return vec2f(n.y,-n.x)*curl;
}
