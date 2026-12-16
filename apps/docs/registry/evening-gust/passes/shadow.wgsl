import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { gustStructure } from "../evening-gust.wgsl";
@group(0) @binding(2) var<uniform> light:vec4f;
@group(0) @binding(0) var<uniform> span:f32;
@group(0) @binding(1) var<uniform> time:f32;
struct Shadow { @location(0) color: vec4f, @builtin(frag_depth) depth:f32 }
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> Shadow {
  let roof = (pixel.xy/512.0-.5)*10.0+vec2f(0,3);
  if(light.w>0.){
    let start = vec3f(roof.x,3.-roof.y,-3)+5.*light.xyz;
    let blocker = gustStructure(Ray(start,0.,-light.xyz,10.),span,time);
    return Shadow(vec4f(0),select(1.,.1*blocker.t,blocker.material!=0u));
  }
  // Inverse of the oblique map in scene.ts: one unit of t descends one metre.
  let down = vec3f(-.445,-.418,1)/.418;
  let start = vec3f(roof.x,1,-roof.y)-down*.1;
  let h = gustStructure(Ray(start,0.,down,2.),span,time);
  return Shadow(vec4f(0),select(1.,.49+.1*h.t,h.material!=0u));
}
