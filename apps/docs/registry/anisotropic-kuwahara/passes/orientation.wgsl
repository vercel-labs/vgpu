import { structureTensorOrientation } from "../anisotropic-kuwahara.wgsl";

@group(0) @binding(0) var src: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let tensor = textureLoad(src, vec2i(position.xy), 0).rgb;
  return vec4f(structureTensorOrientation(tensor), 1);
}
