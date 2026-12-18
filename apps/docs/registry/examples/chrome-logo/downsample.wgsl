// 4 bilinear taps = a 4x4 box from the level above, wrapping horizontally.
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  let c = textureSampleLevel(src, samp, uv + vec2f(-t.x, -t.y), 0.0)
        + textureSampleLevel(src, samp, uv + vec2f(t.x, -t.y), 0.0)
        + textureSampleLevel(src, samp, uv + vec2f(-t.x, t.y), 0.0)
        + textureSampleLevel(src, samp, uv + vec2f(t.x, t.y), 0.0);
  return vec4f(c.rgb * 0.25, 1.0);
}
