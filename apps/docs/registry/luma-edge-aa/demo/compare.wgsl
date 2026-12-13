@group(0) @binding(0) var inputImage: texture_2d<f32>;
@group(0) @binding(1) var filtered: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let side = i32(p.x) - i32(textureDimensions(filtered).x / 2u);
  if (side == 0) { return vec4f(1.0); }
  if (side < 0) { return textureLoad(inputImage,vec2i(p.xy),0); }
  return textureLoad(filtered,vec2i(p.xy),0);
}
