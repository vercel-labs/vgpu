@group(0) @binding(0) var light: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let L = textureLoad(light,vec2i(uv*vec2f(textureDimensions(light))),0).rgb;
  return vec4f(pow(1.0-exp(-L),vec3f(1.0/2.2)),1.0);
}
