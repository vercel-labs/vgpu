import { loopBlinnCoverage } from "./loop-blinn-curves.wgsl";
struct Vertex { @builtin(position) position: vec4f, @location(0) field: vec4f }
struct Viewport { scale: vec2f }
@group(0) @binding(0) var<uniform> viewport: Viewport;
@vertex fn vs_main(@location(0) xy: vec2f, @location(1) field: vec4f) -> Vertex {
  return Vertex(vec4f((xy - .5) * vec2f(2, -2) * viewport.scale, 0, 1), field);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  return vec4f(loopBlinnCoverage(v.field.xyz, round(v.field.w)));
}
