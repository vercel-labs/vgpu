// One texel per 8x8 full-size tile. Gather four signed radii at each
// 2x2 intersection; unlike a filtered sample this preserves thin silhouettes.
@group(0) @binding(0) var packedLens: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let base = vec2i(pixel.xy)*8;
  let texel = 1. / vec2f(textureDimensions(packedLens));
  var lo = vec4f(16.);
  var hi = vec4f(-16.);
  for (var y = 1; y < 8; y += 2) {
    for (var x = 1; x < 8; x += 2) {
      let r = textureGather(3, packedLens, samp, vec2f(base+vec2i(x,y))*texel);
      lo = min(lo, r);
      hi = max(hi, r);
    }
  }
  let low = min(min(lo.x, lo.y), min(lo.z, lo.w));
  let high = max(max(hi.x, hi.y), max(hi.z, hi.w));
  return vec4f(low,high,0.,0.);
}
