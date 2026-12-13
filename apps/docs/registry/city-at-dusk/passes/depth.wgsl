import { View, Lot, project, cityHull } from "../city.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<uniform> sweep: f32;
// Only nearby opaque cores. Their inset leaves a guard for the reduced raster.
@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  let row = i32(round((600.0-view.eye.z)/46.0))+i32(i/18u)-9;
  let lot = lots[u32(clamp(row,0,83))*72u+27u+i%18u];
  if (lot.origin.w>=12.0) { return vec4f(0,0,2,1); }
  let q = cityHull(v);
  let h = lot.movement.w;
  let p = lot.origin.xyz+vec3f(q.x*11.9*lot.scale.x,(q.y+1.0)*0.30*h,q.z*(11.9*lot.scale.z-sweep));
  return project(view,p);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 { return p.z; }
