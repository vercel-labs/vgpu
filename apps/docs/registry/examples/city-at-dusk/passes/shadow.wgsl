import { Lot, cityHull } from "../city.wgsl";
@group(0) @binding(0) var<uniform> light: mat4x4f;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let lot = lots[i];
  let q = cityHull(v);
  let p = vec3f(q.x*14.7*lot.scale.x,(1.0+q.y)*0.4*lot.movement.w,q.z*14.7*lot.scale.z);
  return light*vec4f(lot.origin.xyz+p,1);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 { return p.z; }
