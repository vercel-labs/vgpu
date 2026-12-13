import { View, Lot, project, corner } from "../city.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<storage,read> kit: array<vec4f>;
@vertex fn vs_main(@location(0) vertex: vec4f, @builtin(instance_index) id: u32) -> @builtin(position) vec4f {
  let lot = lots[id];
  return project(view,lot.origin.xyz+lot.scale.xyz*kit[corner(lot,u32(vertex.x))].xyz);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 { return 1.0/(p.w*8192.0); }
