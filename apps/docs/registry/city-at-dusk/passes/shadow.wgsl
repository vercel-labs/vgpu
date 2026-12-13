import { Lot, corner } from "../city.wgsl";
@group(0) @binding(0) var<uniform> light: mat4x4f;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<storage,read> kit: array<vec4f>;
@vertex fn vs_main(@location(0) vertex: vec4f, @builtin(instance_index) id: u32) -> @builtin(position) vec4f {
  let lot = lots[id];
  return light*vec4f(lot.origin.xyz+lot.scale.xyz*kit[corner(lot,u32(vertex.x))].xyz,1.0);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 { return p.z; }
