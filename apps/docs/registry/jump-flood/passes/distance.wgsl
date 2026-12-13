import { jumpFloodDistance } from "../jump-flood.wgsl";

@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let pair = textureLoad(src,vec2i(pos.xy),0);
  let far = length(vec2f(textureDimensions(src)));
  return vec4f(jumpFloodDistance(floor(pos.xy),pair,far),0.0,1.0);
}
