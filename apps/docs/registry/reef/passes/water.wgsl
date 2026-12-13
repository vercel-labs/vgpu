import { ReefView, reefLens, reefBasis, reefLight, reefMist, reefPattern } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@vertex fn vs_main(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(array<vec2f,3>(vec2f(-1,-1),vec2f(-1,3),vec2f(3,-1))[i],0.999,1);
}
@fragment fn fs_main(@builtin(position) frag:vec4f) -> @location(0) vec4f {
  let uv = frag.xy/view.size*2.-1.;
  let d = normalize(reefBasis(view)*vec3f(uv*vec2f(1,-1)*reefLens(view),1));
  var col = reefLight(d,view);
  let slope = d.x/(0.82+d.y*0.42)+0.27*d.y;
  let shaft = 0.5+0.24*sin(38.*slope+0.38*view.time)+0.15*cos(73.*slope)+0.1*sin(131.*slope-view.time*0.3);
  if (d.y < -0.03) {
    let p = view.eye-d*view.eye.y/d.y;
    let ripple = 0.9+0.1*sin(14.*p.z+2.*sin(p.x*2.+p.z));
    let channel = 1.-smoothstep(1.,6.,abs(p.x-15.+sin(p.z)));
    let bed = vec3f(0.47,0.65,0.54)*ripple*channel*view.light*reefPattern(p,view.time);
    col = reefMist(p,bed,view);
  }
  col += view.light*vec3f(0.045,0.22,0.19)*shaft*shaft*max(0.,d.y+0.42);
  return vec4f(col*(1.-0.23*dot(uv,uv)),1);
}
