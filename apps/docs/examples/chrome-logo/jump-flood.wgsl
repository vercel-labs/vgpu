// One jump-flood step: keep the nearest seed among the 3×3 neighbours `step`
// texels apart. log2(size) + 1 steps give every texel its closest outline point.
struct Params { step: f32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var src: texture_2d<f32>;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(src));
  let p = vec2i(uv * vec2f(dims));
  let c = vec2f(p) + 0.5;
  let s = i32(params.step);
  var best = vec2f(-1.0);
  var bestD = 1e9;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = p + vec2i(x, y) * s;
      if (any(q < vec2i(0)) || any(q >= dims)) { continue; }
      let seed = textureLoad(src, q, 0).xy;
      if (seed.x < 0.0) { continue; }
      let d = distance(seed, c);
      if (d < bestD) { bestD = d; best = seed; }
    }
  }
  return vec4f(best, 0.0, 1.0);
}
