import { Ray } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { gustStructure } from "../evening-gust.wgsl";
@group(0) @binding(2) var<uniform> light:vec4f;
@group(0) @binding(0) var<uniform> span:f32;
@group(0) @binding(1) var<uniform> time:f32;
@group(0) @binding(3) var<uniform> rotation:vec2f;
struct Shadow { @location(0) color: vec4f, @builtin(frag_depth) depth:f32 }
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> Shadow {
  let xy = (pixel.xy/512.-.5)*vec2f(10,-10);
  let start = vec3f(xy.x,xy.y*rotation.x,xy.y*rotation.y-3.)+5.*light.xyz;
  let blocker = gustStructure(Ray(start,0.,-light.xyz,10.),span,time);
  return Shadow(vec4f(0),select(1.,.1*blocker.t,blocker.material!=0u));
}
