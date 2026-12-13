@group(0) @binding(0) var mask: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = floor(pos.xy);
  let missing = vec2f(-1.0);
  return select(vec4f(missing,p), vec4f(p,missing), textureLoad(mask,vec2i(p),0).r >= 0.5);
}
