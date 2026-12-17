@group(0) @binding(0) var picture: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return textureLoad(picture, vec2i(p.xy), 0);
}
