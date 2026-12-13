@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let metres = textureLoad(src,vec2i(p.xy),0).a;
  return vec4f(metres,0,0,1);
}
