import { sphereTracingCpu, sphereTracingNormalCpu, SphereTracingOptions } from "./sphere-tracing.wgsl";
@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  if (f.y >= 3.0) {
    let options = SphereTracingOptions(0.0, 8.0, 0.15, 0.0, 1.0, 2u);
    let ray = vec3f(0, 0, select(1.0, -1.0, f.x > 1.0));
    let hit = sphereTracingCpu(vec3f(0, 0, 1.125), ray, options);
    return vec4f(hit.t, f32(hit.steps), select(0.0, 1.0, hit.hit), 0);
  }
  let o = vec3f(floor(f.x) / 64.0,0,3);
  let d = vec3f(0,0,-1);
  let settings = SphereTracingOptions(select(0.0,2.5,f.y>1.0),6.0,0.0001,select(0.0,0.01,f.y>2.0),1.25,128u);
  let h = sphereTracingCpu(o,d,settings);
  let n = sphereTracingNormalCpu(o + d*h.t,0.01);
  return vec4f(h.t,f32(h.steps),select(0.0,1.0,h.hit),n.x);
}
