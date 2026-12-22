@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var raw: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let x = i32(p.x) - i32(textureDimensions(src).x / 2u);
  if (x == 0) { return vec4f(1.0); }
  let colour = select(textureLoad(raw,vec2i(p.xy),0),textureLoad(src,vec2i(p.xy),0),x > 0);
  return vec4f(sqrt(colour.rgb),1.0);
}
