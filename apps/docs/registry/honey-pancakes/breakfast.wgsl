export struct View { size: vec2f, scale: f32, melt: f32 }
export fn eye() -> vec3f { return vec3f(0,0.395,0.9186811); }
export fn up() -> vec3f { return vec3f(0,0.9186811,-0.395); }
// The simulation and mesh cover the full plate and spout with the same cell budget.
export fn spacing() -> vec3f { return vec3f(28.0/96,24.0/56,28.0/96); }
export fn crust(p: vec3f) -> vec3f {
  let layer = clamp(floor((p.y+0.045*p.z+0.063*sin(1.8*p.x)*sin(p.z))/1.6),0,3);
  let q = p.xz+0.32*sin(layer*3.93+vec2f(1,3));
  let h = p.y+0.045*p.z-0.8-layer*1.6+0.063*sin(p.x*1.8)*sin(p.z);
  let r = length(q)-8.94+0.15*sin(1.25*q.x+layer)*cos(q.y)+0.14*cos(0.7*q.y+layer);
  let d = vec2f(r,abs(h)-0.775)+0.49;
  return vec3f(length(max(d,vec2f(0)))+min(max(d.x,d.y),0)-0.49,h,layer);
}
export fn butter(p: vec3f, melt: f32) -> f32 {
  let q = p.xz-vec2f(-3.7,-3.1);
  let radius = 0.32+0.18*melt;
  let d = abs(vec3f(dot(q,vec2f(0.93,0.37)),p.y+0.045*p.z-6.63+0.16*melt,dot(q,vec2f(-0.37,0.93))))-vec3f(1.53,0.19,1.22)-vec3f(0.38,0.33,0.38)*melt;
  return length(max(d,vec3f(0)))+min(max(d.x,max(d.y,d.z)),0)-radius;
}
export fn stackDistance(p: vec3f, melt: f32) -> f32 { return min(crust(p).x,butter(p,melt)); }
