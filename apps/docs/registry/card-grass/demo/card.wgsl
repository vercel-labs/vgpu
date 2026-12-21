import { cardGrassVertex, cardGrassMask } from "../card-grass.wgsl";
@group(0) @binding(0) var<uniform> view:vec4f;
struct V { @builtin(position) clip:vec4f, @location(0) uv:vec2f, @location(1) hue:vec2f }
@vertex fn vs_main(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32) -> V {
  let s = fract(vec3f(.75487767,.56984029,.381966)*f32(id));
  let row = f32(id/96u)/24.0;
  let x = (f32(id%96u)+s.x-48.0)*.057;
  let y = -.15-row*.97+.1*sin(x*3.0+row*4.0)-.09*s.y;
  let gust = .5+.5*sin(4.0*x+row*3.0-2.0*view.z);
  let v = cardGrassVertex(i,vec3f(x,y,0),vec2f(.21,.26+.31*s.z),s.y*6.28,vec2f(.22*gust,0));
  return V(vec4f(v.position.x*view.y/view.x,v.position.y+v.position.z*.32,.5,1),v.uv,vec2f(s.z, gust));
}
@fragment fn fs_main(v:V) -> @location(0) vec4f {
  if (cardGrassMask(v.uv,v.hue.x)<0.0) {discard;}
  let tip = mix(vec3f(.32,.74,.49),vec3f(1,.89,.42),v.hue.y);
  return vec4f(mix(vec3f(.025,.14,.17),tip,v.uv.y*(.55+.55*v.hue.x)),1);
}
