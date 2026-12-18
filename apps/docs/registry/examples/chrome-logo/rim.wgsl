// Outward wall direction in object space (y up), from the gradient of a wide
// blur so the mask's pixel stair-steps don't reach the side-wall reflections.
@group(0) @binding(0) var src: texture_2d<f32>;

fn at(p: vec2i, d: vec2i) -> f32 {
  return textureLoad(src, clamp(p, vec2i(0), d - 1), 0).r;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = vec2i(textureDimensions(src));
  let p = vec2i(uv * vec2f(d));
  let g = vec2f(at(p - vec2i(1, 0), d) - at(p + vec2i(1, 0), d), at(p + vec2i(0, 1), d) - at(p - vec2i(0, 1), d));
  let l = length(g);
  return vec4f(select(vec2f(0.0), g / l, l > 1e-6), 0.0, 1.0);
}
