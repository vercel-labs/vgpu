import { kuwaharaSectorWeight } from "../anisotropic-kuwahara.wgsl";

struct KuwaharaOptions { radius: f32, sectors: u32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var flow: texture_2d<f32>;
@group(0) @binding(2) var table: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;
@group(0) @binding(4) var<uniform> params: KuwaharaOptions;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = vec2i(position.xy);
  let center = textureLoad(src, p, 0);
  let field = textureLoad(flow, p, 0);
  let t = normalize(field.xy);
  let n = vec2f(-t.y, t.x);
  let stretch = 1.0 + field.z;
  let major = params.radius * stretch;
  let minor = params.radius / stretch;
  let bounds = vec2i(ceil(sqrt(t * t * major * major + n * n * minor * minor)));
  var sums: array<vec4f, 8>;
  var squares: array<f32, 8>;
  for (var y = -bounds.y; y <= bounds.y; y++) {
    for (var x = -bounds.x; x <= bounds.x; x++) {
      let delta = vec2f(f32(x), f32(y));
      let q = vec2f(dot(delta, t) / major, dot(delta, n) / minor);
      if (dot(q, q) > 1.0) { continue; }
      let coord = clamp(p + vec2i(x, y), vec2i(0), vec2i(textureDimensions(src)) - 1);
      // Centre the moments to avoid subtracting nearly equal values on flat patches.
      let rgb = (textureLoad(src, coord, 0).rgb - center.rgb) * 255.0;
      let energy = dot(rgb, rgb);
      for (var base = 0u; base < params.sectors; base += 4u) {
        let weights = kuwaharaSectorWeight(table, linearSampler, select(q, -q, base != 0u));
        for (var i = 0u; i < 4u; i++) {
          sums[base + i] += weights[i] * vec4f(rgb, 1);
          squares[base + i] += weights[i] * energy;
        }
      }
    }
  }
  var result = vec4f(0);
  for (var i = 0u; i < params.sectors; i++) {
    let mean = sums[i].rgb / sums[i].w;
    let variance = max(0.0, squares[i] / sums[i].w - dot(mean, mean));
    let v2 = variance * variance;
    result += vec4f(mean, 1) / (1.0 + v2 * v2);
  }
  return vec4f(center.rgb + result.rgb / (255.0 * result.w), center.a);
}
