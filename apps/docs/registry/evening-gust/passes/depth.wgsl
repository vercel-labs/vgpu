import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { gustStructure } from "../evening-gust.wgsl";
@group(0) @binding(0) var<uniform> camera:vec4f;
@group(0) @binding(1) var<uniform> span:f32;
@group(0) @binding(2) var<uniform> time:f32;

// The padded viewport keeps offscreen neighbours in the spiral search.
// With ray.z = -1 the hit parameter is positive axial depth in metres.
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) f32 {
  let xy = (pixel.xy-.5*camera.xy)*vec2f(1,-1)/camera.z;
  let h = gustStructure(Ray(vec3f(camera.w,0,0),.01,vec3f(xy,-1),30.),span,time);
  return select(h.t,0.,h.material==0u);
}
