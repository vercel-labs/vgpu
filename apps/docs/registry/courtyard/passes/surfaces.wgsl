import { CourtyardView } from "../courtyard.wgsl";
@group(0) @binding(0) var<uniform> camera: CourtyardView;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) @interpolate(flat, either) id: f32,
  @location(2) blade: vec3f,
}
@vertex fn vs_main(@location(0) point: vec3f, @location(1) material: f32, @location(2) blade: vec4f) -> Vertex {
  let delta = point - camera.eye;
  let xy = vec2f(dot(delta, camera.right), dot(delta, camera.up));
  let depth = dot(delta, camera.forward);
  let clip = vec4f(2.0 * camera.focal * xy / vec2f(camera.width, camera.height), depth - 0.04, depth);
  return Vertex(clip, point, material, blade.xyz);
}
struct Surface { @location(0) distance: f32, @location(1) data: vec4f }
@fragment fn fs_main(input: Vertex) -> Surface {
  var n = normalize(cross(dpdy(input.world), dpdx(input.world)));
  if (dot(input.blade, input.blade) > 0.01) { n = normalize(input.blade); }
  return Surface(dot(input.world - camera.eye, camera.forward), vec4f(n, input.id));
}
