// Jump-flood seeds: boundary texels store their own position, moved onto the
// 0.5 isoline of the blurred mask so distances are sub-texel instead of
// stepping by whole texels along the rim.
@group(0) @binding(0) var edge: texture_2d<f32>;

fn inside(p: vec2i, d: vec2i) -> bool {
  return textureLoad(edge, clamp(p, vec2i(0), d - 1), 0).r > 0.5;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = vec2i(textureDimensions(edge));
  let p = vec2i(uv * vec2f(d));
  let me = inside(p, d);
  let boundary = me != inside(p + vec2i(1, 0), d) || me != inside(p - vec2i(1, 0), d)
              || me != inside(p + vec2i(0, 1), d) || me != inside(p - vec2i(0, 1), d);
  if (!boundary) { return vec4f(-1.0); }
  let m = textureLoad(edge, p, 0).r;
  let g = vec2f(
    textureLoad(edge, clamp(p + vec2i(1, 0), vec2i(0), d - 1), 0).r - textureLoad(edge, clamp(p - vec2i(1, 0), vec2i(0), d - 1), 0).r,
    textureLoad(edge, clamp(p + vec2i(0, 1), vec2i(0), d - 1), 0).r - textureLoad(edge, clamp(p - vec2i(0, 1), vec2i(0), d - 1), 0).r,
  ) * 0.5;
  let gl = length(g);
  let shift = select(vec2f(0.0), -g / gl * (m - 0.5) / gl, gl > 1e-4);
  return vec4f(vec2f(p) + 0.5 + clamp(shift, vec2f(-1.0), vec2f(1.0)), 0.0, 1.0);
}
