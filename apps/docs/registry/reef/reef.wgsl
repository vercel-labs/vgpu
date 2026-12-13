export struct ReefView { eye: vec3f, time: f32, predator: vec4f, size: vec2f, light: f32, large: u32, focus: vec3f, pad: f32 }
export struct ReefVertex { point: vec4f, normal: vec4f }
export fn reefBasis(view: ReefView) -> mat3x3f {
  let forward = normalize(view.focus-view.eye);
  let right = normalize(cross(forward,vec3f(0,1,0)));
  return mat3x3f(right,cross(right,forward),forward);
}
export fn reefLens(view: ReefView) -> vec2f {
  return vec2f(view.size.x/view.size.y,1.)*0.455;
}
export fn reefClip(view: ReefView, p: vec3f) -> vec4f {
  let q = transpose(reefBasis(view))*(p-view.eye);
  return vec4f(q.xy/reefLens(view),q.z-0.08,q.z);
}
export fn reefLight(d: vec3f, view: ReefView) -> vec3f {
  let sun = normalize(vec3f(-0.38,0.73,-0.7));
  let halo = pow(max(dot(sun,d),0.),8.);
  let height = smoothstep(-0.5,0.65,d.y);
  let water = mix(vec3f(0.001,0.016,0.059),vec3f(0.009,0.48,0.61),height);
  return water + view.light * halo * vec3f(0.34,0.87,0.81);
}
export fn reefMist(p: vec3f, col: vec3f, v: ReefView) -> vec3f {
  let delta = p-v.eye;
  let tr = exp(-length(delta)*vec3f(0.145,0.068,0.047));
  return mix(reefLight(normalize(delta),v),col,tr);
}
export fn reefPattern(p: vec3f, time: f32) -> f32 {
  var q = p.xz*2.3+p.y*vec2f(0.55,-0.8);
  q += 0.5*sin(q.yx*1.2+time*0.7)+0.24*cos(q*2.-time);
  let h = sin(q.x+time*0.32)+cos(q.y-time*0.5)+0.7*sin(dot(q,vec2f(1.5,-1.1)));
  return 0.62+0.25*h+1.5*exp(-6.5*abs(h));
}
