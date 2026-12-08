// Pyramid bloom filters, after J. Jimenez 2014, "Next Generation Post Processing in Call of Duty:
// Advanced Warfare" (https://advances.realtimerendering.com/s2014/index.html). Pure primitive module:
// functions only; the entry shaders declare the texture, the sampler and the uniforms.
//
// Colours are linear HDR RGB. `samp` must be a bilinear, clamp-to-edge sampler. `texel` is the size
// of one texel of `src` (the texture being sampled) in uv units: 1 / textureDimensions(src).
//
// Downsample, 13 taps at these offsets in source texels, around the output uv:
//   a(-2,-2) b(0,-2) c(2,-2)
//      j(-1,-1)  k(1,-1)
//   d(-2, 0) e(0, 0) f(2, 0)
//      l(-1, 1)  m(1, 1)
//   g(-2, 2) h(0, 2) i(2, 2)
//   result = 0.125 e + 0.03125 (a+c+g+i) + 0.0625 (b+d+f+h) + 0.125 (j+k+l+m)     (sums to 1)
//
// Firefly variant (first downsample only): five boxes, each the mean of four taps:
//   centre (j,k,l,m) weight 0.5; corners (a,b,d,e) (b,c,e,f) (d,e,g,h) (e,f,h,i) weight 0.125 each.
//   result = sum weight * box / (1 + luma(box)); not renormalized, so bright areas come out darker.
//
// Upsample, 3 x 3 tent at offsets (dx, dy) * radius * texel, weights (1 2 1; 2 4 2; 1 2 1) / 16.

const PYRAMID_BLOOM_LUMA: vec3f = vec3f(0.2126, 0.7152, 0.0722);

// Rec. 709 luminance of a linear RGB colour.
export fn pyramidBloomLuma(rgb: vec3f) -> f32 {
  return dot(rgb, PYRAMID_BLOOM_LUMA);
}

fn pyramidBloomTap(src: texture_2d<f32>, samp: sampler, uv: vec2f, texel: vec2f, offset: vec2f) -> vec3f {
  return textureSampleLevel(src, samp, uv + offset * texel, 0.0).rgb;
}

// Box weight 1 / (1 + luma). Negative luma (invalid input) is treated as 0 so the weight stays <= 1.
fn pyramidBloomKarisWeight(box: vec3f) -> f32 {
  return 1.0 / (1.0 + max(pyramidBloomLuma(box), 0.0));
}

// 13-tap downsample of `src` at `uv`; `texel` is the source texel size.
export fn pyramidBloomDownsample(src: texture_2d<f32>, samp: sampler, uv: vec2f, texel: vec2f) -> vec3f {
  let a = pyramidBloomTap(src, samp, uv, texel, vec2f(-2.0, -2.0));
  let b = pyramidBloomTap(src, samp, uv, texel, vec2f(0.0, -2.0));
  let c = pyramidBloomTap(src, samp, uv, texel, vec2f(2.0, -2.0));
  let d = pyramidBloomTap(src, samp, uv, texel, vec2f(-2.0, 0.0));
  let e = pyramidBloomTap(src, samp, uv, texel, vec2f(0.0, 0.0));
  let f = pyramidBloomTap(src, samp, uv, texel, vec2f(2.0, 0.0));
  let g = pyramidBloomTap(src, samp, uv, texel, vec2f(-2.0, 2.0));
  let h = pyramidBloomTap(src, samp, uv, texel, vec2f(0.0, 2.0));
  let i = pyramidBloomTap(src, samp, uv, texel, vec2f(2.0, 2.0));
  let j = pyramidBloomTap(src, samp, uv, texel, vec2f(-1.0, -1.0));
  let k = pyramidBloomTap(src, samp, uv, texel, vec2f(1.0, -1.0));
  let l = pyramidBloomTap(src, samp, uv, texel, vec2f(-1.0, 1.0));
  let m = pyramidBloomTap(src, samp, uv, texel, vec2f(1.0, 1.0));
  return 0.125 * e
    + 0.03125 * (a + c + g + i)
    + 0.0625 * (b + d + f + h)
    + 0.125 * (j + k + l + m);
}

// 13-tap downsample with firefly suppression (luma-weighted boxes); `texel` is the source texel size.
export fn pyramidBloomDownsampleFirefly(src: texture_2d<f32>, samp: sampler, uv: vec2f, texel: vec2f) -> vec3f {
  let a = pyramidBloomTap(src, samp, uv, texel, vec2f(-2.0, -2.0));
  let b = pyramidBloomTap(src, samp, uv, texel, vec2f(0.0, -2.0));
  let c = pyramidBloomTap(src, samp, uv, texel, vec2f(2.0, -2.0));
  let d = pyramidBloomTap(src, samp, uv, texel, vec2f(-2.0, 0.0));
  let e = pyramidBloomTap(src, samp, uv, texel, vec2f(0.0, 0.0));
  let f = pyramidBloomTap(src, samp, uv, texel, vec2f(2.0, 0.0));
  let g = pyramidBloomTap(src, samp, uv, texel, vec2f(-2.0, 2.0));
  let h = pyramidBloomTap(src, samp, uv, texel, vec2f(0.0, 2.0));
  let i = pyramidBloomTap(src, samp, uv, texel, vec2f(2.0, 2.0));
  let j = pyramidBloomTap(src, samp, uv, texel, vec2f(-1.0, -1.0));
  let k = pyramidBloomTap(src, samp, uv, texel, vec2f(1.0, -1.0));
  let l = pyramidBloomTap(src, samp, uv, texel, vec2f(-1.0, 1.0));
  let m = pyramidBloomTap(src, samp, uv, texel, vec2f(1.0, 1.0));
  let centre = 0.25 * (j + k + l + m);
  let topLeft = 0.25 * (a + b + d + e);
  let topRight = 0.25 * (b + c + e + f);
  let bottomLeft = 0.25 * (d + e + g + h);
  let bottomRight = 0.25 * (e + f + h + i);
  return 0.5 * centre * pyramidBloomKarisWeight(centre)
    + 0.125 * topLeft * pyramidBloomKarisWeight(topLeft)
    + 0.125 * topRight * pyramidBloomKarisWeight(topRight)
    + 0.125 * bottomLeft * pyramidBloomKarisWeight(bottomLeft)
    + 0.125 * bottomRight * pyramidBloomKarisWeight(bottomRight);
}

// 3 x 3 tent upsample of the smaller level `src` at `uv`; `texel` is the texel size of `src` and
// `radius` scales the tap spacing in those texels.
export fn pyramidBloomUpsample(src: texture_2d<f32>, samp: sampler, uv: vec2f, texel: vec2f, radius: f32) -> vec3f {
  let s = texel * radius;
  var sum = 4.0 * textureSampleLevel(src, samp, uv, 0.0).rgb;
  sum += 2.0 * textureSampleLevel(src, samp, uv + vec2f(-s.x, 0.0), 0.0).rgb;
  sum += 2.0 * textureSampleLevel(src, samp, uv + vec2f(s.x, 0.0), 0.0).rgb;
  sum += 2.0 * textureSampleLevel(src, samp, uv + vec2f(0.0, -s.y), 0.0).rgb;
  sum += 2.0 * textureSampleLevel(src, samp, uv + vec2f(0.0, s.y), 0.0).rgb;
  sum += textureSampleLevel(src, samp, uv + vec2f(-s.x, -s.y), 0.0).rgb;
  sum += textureSampleLevel(src, samp, uv + vec2f(s.x, -s.y), 0.0).rgb;
  sum += textureSampleLevel(src, samp, uv + vec2f(-s.x, s.y), 0.0).rgb;
  sum += textureSampleLevel(src, samp, uv + vec2f(s.x, s.y), 0.0).rgb;
  return sum * (1.0 / 16.0);
}
