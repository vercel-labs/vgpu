import { bokehGatherDofCoc } from "../bokeh-gather-dof.wgsl";
struct Lens { focus: f32, scale: f32, limit: f32 }
@group(0) @binding(0) var<uniform> lens: Lens;
@group(0) @binding(1) var color: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let xy = vec2i(p.xy);
  let z = textureLoad(depth, xy, 0).r;
  return vec4f(textureLoad(color, xy, 0).rgb, bokehGatherDofCoc(z, lens.focus, lens.scale, lens.limit));
}
