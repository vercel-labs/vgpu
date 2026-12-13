import { View, Lot, project, corner } from "../city.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<storage,read> kit: array<vec4f>;
@group(0) @binding(3) var<storage,read> ids: array<u32>;
struct Vertex { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) seed: f32, @location(2) normal: vec3f }
@vertex fn vs_main(@location(0) vertex: vec4f, @builtin(instance_index) i: u32) -> Vertex {
  let lot = lots[ids[i]];
  let p = lot.origin.xyz+lot.scale.xyz*kit[corner(lot,u32(vertex.x))].xyz;
  return Vertex(project(view,p),p,lot.scale.w,vertex.yzw);
}
struct Surface { @location(0) depth: f32, @location(1) data: vec4f, @location(2) velocity: vec2f }
@fragment fn fs_main(v: Vertex) -> Surface {
  let normal = v.normal;
  let old = project(view,v.world-vec3f(0,0,view.travel));
  let previous = view.size*(0.5+vec2f(0.5,-0.5)*old.xy/max(old.w,0.5));
  return Surface(1.0/v.clip.w,vec4f(normal,v.seed),v.clip.xy-previous);
}
