@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = textureLoad(src, vec2i(p.xy), 0).rgb;
  return vec4f(pow(1.0-exp(-c), vec3f(1.0/2.2)), 1.0);
}
