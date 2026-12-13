import { edgeAdaptiveUpsample } from "../edge-adaptive-upscale.wgsl";
struct EdgeParams { size: vec2u }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: EdgeParams;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(edgeAdaptiveUpsample(src,vec2i(p.xy),params.size),1.0);
}
