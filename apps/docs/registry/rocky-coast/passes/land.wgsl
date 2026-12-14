import { CoastVertex } from "../rocky-coast.wgsl";
@group(0) @binding(0) var<storage,read> mesh: array<CoastVertex>;

// Orthographic survey of the exposed shelf for foam and spray, independent of camera.
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = mesh[i].position.xyz;
  return vec4f(p.x / 80.0, 1.0 + p.z / 80.0, saturate((p.y + 8.0) / 64.0), 1);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(64.0 * p.z - 8.0, 0, 0, 1);
}
