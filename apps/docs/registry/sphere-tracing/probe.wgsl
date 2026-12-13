import { sphereTrace, sphereTraceNormal, SphereTraceOptions } from "./sphere-tracing.wgsl";
@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let o = vec3f(floor(f.x) / 64.0,0,3);
  let d = vec3f(0,0,-1);
  let settings = SphereTraceOptions(select(0.0,2.5,f.y>1.0),6.0,0.0001,select(0.0,0.01,f.y>2.0),1.25,128u);
  let h = sphereTrace(o,d,settings);
  let n = sphereTraceNormal(o + d*h.t,0.01);
  return vec4f(h.t,f32(h.steps),select(0.0,1.0,h.hit),n.x);
}
