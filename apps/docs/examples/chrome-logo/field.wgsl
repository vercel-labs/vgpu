// r = signed distance, g = inflated height, (b, a) = the height gradient at
// full precision, so the march reads normals from one filtered sample instead
// of finite differences of a half-float texture.
struct Params { bevel: f32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var seeds: texture_2d<f32>;
@group(0) @binding(2) var edge: texture_2d<f32>;
@group(0) @binding(3) var fine: texture_2d<f32>;
@group(0) @binding(4) var body: texture_2d<f32>;
@group(0) @binding(5) var soft: texture_2d<f32>;

fn inflate(q: vec2i) -> f32 {
  return mix(textureLoad(body, q, 0).r, textureLoad(fine, q, 0).r, params.bevel);
}

fn height(p: vec2i, d: vec2i) -> f32 {
  let q = clamp(p, vec2i(0), d - 1);
  return inflate(q) * textureLoad(edge, q, 0).r;
}

// Residual stair-steps in the mask survive the narrow edge blur as a ripple in
// the rim's slope, which chrome magnifies at grazing angles. Shading uses a
// softer edge; the silhouette keeps the sharp one.
fn shadingHeight(p: vec2i, d: vec2i) -> f32 {
  let q = clamp(p, vec2i(0), d - 1);
  return inflate(q) * textureLoad(soft, q, 0).r;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(seeds));
  let d = vec2i(dims);
  let p = vec2i(uv * dims);
  let a = textureLoad(edge, p, 0).r;
  let seed = textureLoad(seeds, p, 0).xy;
  let h = height(p, d);
  let dist = distance(seed, vec2f(p) + 0.5) / dims.x;
  // Within a texel or two of the outline, measure to the blurred mask's 0.5
  // isoline directly: smooth and sub-texel, where jump-flood distances facet.
  let ex = textureLoad(edge, clamp(p + vec2i(1, 0), vec2i(0), d - 1), 0).r - textureLoad(edge, clamp(p - vec2i(1, 0), vec2i(0), d - 1), 0).r;
  let ey = textureLoad(edge, clamp(p + vec2i(0, 1), vec2i(0), d - 1), 0).r - textureLoad(edge, clamp(p - vec2i(0, 1), vec2i(0), d - 1), 0).r;
  let gl = length(vec2f(ex, ey)) * 0.5;
  let near = (0.5 - a) / max(gl, 1e-4);
  let jfa = select(dist, -dist, a > 0.5);
  let sdf = select(jfa, near / dims.x, gl > 0.02 && abs(near) < 1.5);
  let gx = (shadingHeight(p + vec2i(1, 0), d) - shadingHeight(p - vec2i(1, 0), d)) * 0.5 * dims.x;
  let gy = -(shadingHeight(p + vec2i(0, 1), d) - shadingHeight(p - vec2i(0, 1), d)) * 0.5 * dims.y;
  return vec4f(sdf, h, gx, gy);
}
