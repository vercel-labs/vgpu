import { View, Lot, project, cityOrigin, cityRotate } from "../city.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<storage,read> slots: array<u32>;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f, @location(1) finish: f32,
  @location(2) local: vec2f, @location(3) previous: vec4f,
}
@vertex fn vs_main(@location(0) vertex: vec4f, @location(1) attributes: vec4f, @builtin(instance_index) i: u32) -> Vertex {
  let lot = lots[slots[u32(vertex.w)*arrayLength(&lots)+i]];
  let p = cityOrigin(lot,view.time)+cityRotate(lot.scale.xyz*vertex.xyz,lot.movement.xy);
  let normal = normalize(cityRotate(attributes.xyz/lot.scale.xyz,lot.movement.xy));
  let old = project(view,p-vec3f(0,0,view.travel+lot.movement.z*view.shutter));
  let horizontal = select(vertex.x,vertex.z,abs(attributes.x)>0.5);
  // Axial panes need two scale factors, not a general normal. Tag them
  // above the unit range and store the scaled positive local U axis in xz.
  var surface=normal;
  if ((attributes.w==0.0 || attributes.w==6.0) && abs(normal.y)<.001 && abs(normal.x*normal.z)<.001) {
    let u=select(vec3f(lot.scale.x,0,0),vec3f(0,0,lot.scale.z),abs(attributes.x)>.5);
    let axis=cityRotate(u,lot.movement.xy);
    surface=vec3f(axis.x,2.0+lot.scale.y,axis.z);
  }
  return Vertex(project(view,p),surface,attributes.w+lot.scale.w*0.96,vec2f(horizontal,vertex.y),old);
}
struct Surface { @location(0) depth: f32, @location(1) data: vec4f, @location(2) motion: vec4f }
@fragment fn fs_main(v: Vertex) -> Surface {
  let previous = view.size*(0.5+vec2f(0.5,-0.5)*v.previous.xy/max(v.previous.w,0.5));
  return Surface(1.0/v.clip.w,vec4f(v.normal,v.finish),vec4f(v.clip.xy-previous,v.local));
}
