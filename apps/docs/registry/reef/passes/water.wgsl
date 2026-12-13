import { ReefView, reefLens, reefBasis, reefLight, reefMist, reefPattern } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var<storage,read> sediment: array<vec4f>;
fn sandAt(p:vec2u) -> f32 { return sediment[128u*p.y+p.x].z; }
fn suspendedSand(p:vec2f) -> f32 {
  let uv = (p-vec2f(7,6))*8.;
  if (any(uv<vec2f(0)) || any(uv>=vec2f(127))) { return 0.; }
  let a = vec2u(uv);
  let t = fract(uv);
  return mix(mix(sandAt(a),sandAt(a+vec2u(1,0)),t.x),mix(sandAt(a+vec2u(0,1)),sandAt(a+1u),t.x),t.y);
}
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
    // Sample across the full depth to soften the edge of the plume above the bed.
    var density = 0.;
    for (var layer=1; layer<=12; layer++) {
      let q = p+d*(0.235*f32(layer)/d.y);
      density += 0.25*suspendedSand(q.xz)*(1.-smoothstep(1.5,5.,distance(q.xz,view.predator.xz)));
    }
    let suspended = reefMist(p+d*(2.25/d.y),vec3f(3.6,1.52,0.36)*view.light,view);
    col = mix(col,suspended,0.93*(1.-exp(-1.4*density)));
  }
  col += view.light*vec3f(0.045,0.22,0.19)*shaft*shaft*max(0.,d.y+0.42);
  return vec4f(col*(1.-0.23*dot(uv,uv)),1);
}
