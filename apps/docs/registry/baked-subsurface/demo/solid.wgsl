import { shown } from "./shown.wgsl";
struct Vertex { position: vec3f, normal: vec3f }
struct Camera { clip: mat4x4f, encode: u32 }
@group(0) @binding(0) var<storage, read> mesh: array<Vertex>;
@group(0) @binding(1) var<storage, read> corners: array<u32>;
@group(0) @binding(2) var<storage, read> scattered: array<vec4f>;
@group(0) @binding(3) var<uniform> camera: Camera;
struct Out { @builtin(position) clip: vec4f, @location(0) @interpolate(perspective, centroid) light: vec3f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let v = corners[i];
  return Out(camera.clip * vec4f(mesh[v].position, 1.0), scattered[v].rgb);
}
@fragment fn fs_main(in: Out) -> @location(0) vec4f { return shown(in.light, camera.encode); }
