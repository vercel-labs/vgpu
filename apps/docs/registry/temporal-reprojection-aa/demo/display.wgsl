@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(sqrt(textureLoad(src, vec2i(p.xy), 0).rgb), 1.0);
}
