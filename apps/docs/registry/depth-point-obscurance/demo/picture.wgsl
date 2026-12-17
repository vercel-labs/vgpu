@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(vec3f(textureLoad(image, vec2i(p.xy), 0).r), 1.0);
}
