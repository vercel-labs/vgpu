import { FroxelVolumetricFogGrid } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
@group(0) @binding(0) var<uniform> grid: FroxelVolumetricFogGrid;
struct Vertex { @builtin(position) clip: vec4f, @location(0) delta: vec3f, @location(1) n: vec3f }
@vertex fn vs_main(@location(0) point: vec3f, @location(1) normal: vec3f) -> Vertex {
  let q = point-grid.position;
  let xy = vec2f(dot(q,grid.right)/grid.aspect,dot(q,grid.up))/grid.tanHalfFov;
  let z = dot(q,grid.forward);
  return Vertex(vec4f(xy,z-1.0,z),q,normal);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  return vec4f(normalize(v.n),length(v.delta));
}
