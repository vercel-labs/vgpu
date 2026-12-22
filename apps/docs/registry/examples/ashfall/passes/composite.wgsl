// Lay the ash over the land and the sky.
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var plume: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(plume));
  let uv = pos.xy / vec2f(textureDimensions(scene));
  var g = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let corner = vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0;
    g += 0.25 * textureSampleLevel(plume, samp, uv + 0.6 * corner * texel, 0.0);
  }
  return vec4f(g.rgb + g.a * textureLoad(scene, vec2i(pos.xy), 0).rgb, 1.0);
}
