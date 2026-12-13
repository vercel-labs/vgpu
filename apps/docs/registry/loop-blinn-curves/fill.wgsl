import { loopBlinnCoverage } from "./loop-blinn-curves.wgsl";
struct Vertex { @builtin(position) position: vec4f, @location(0) field: vec4f }
@group(0) @binding(0) var<storage,read> points: array<vec4f>;
struct Viewport { scale:vec2f }
@group(0) @binding(1) var<uniform> viewport: Viewport;
@vertex fn vs_main(@builtin(vertex_index) i:u32) -> Vertex {
  let p = points[2u*i];
  return Vertex(vec4f((p.xy-.5)*vec2f(2,-2)*viewport.scale,0,1),points[2u*i+1u]);
}
@fragment fn fs_main(v:Vertex) -> @location(0) vec4f {
  return vec4f(loopBlinnCoverage(v.field.xyz,round(v.field.w)));
}
