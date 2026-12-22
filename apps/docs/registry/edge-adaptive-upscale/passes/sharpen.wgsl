import { edgeAdaptiveSharpen } from "../edge-adaptive-upscale.wgsl";
struct EdgeParams { strength: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: EdgeParams;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(edgeAdaptiveSharpen(src,vec2i(p.xy),params.strength),1.0);
}
