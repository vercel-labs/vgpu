import { CourtyardView, courtyardLight } from "../courtyard.wgsl";
@group(0) @binding(0) var<uniform> camera: CourtyardView;
@vertex fn vs_main(@location(0) point: vec3f, @location(1) material: f32, @location(2) normal: vec4f) -> @builtin(position) vec4f {
  return vec4f(courtyardLight(camera, point), 1);
}
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  return vec4f(pixel.z);
}
