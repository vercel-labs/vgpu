// The studio HDRI is Radiance RGBE packed losslessly into an RGBA PNG; alpha
// is the shared exponent. Filtering the packed bytes would blend exponents, so
// texels are decoded first and interpolated in linear light, wrapping
// horizontally, into the top level of the environment chain.
@group(0) @binding(0) var src: texture_2d<f32>;

fn texel(p: vec2i, d: vec2i) -> vec3f {
  let q = vec2i(((p.x % d.x) + d.x) % d.x, clamp(p.y, 0, d.y - 1));
  let rgbe = textureLoad(src, q, 0) * 255.0;
  return rgbe.rgb * select(0.0, exp2(rgbe.a - 136.0), rgbe.a > 0.0);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = vec2i(textureDimensions(src));
  let x = uv * vec2f(d) - 0.5;
  let p = vec2i(floor(x));
  let f = x - floor(x);
  let top = mix(texel(p, d), texel(p + vec2i(1, 0), d), f.x);
  let bottom = mix(texel(p + vec2i(0, 1), d), texel(p + vec2i(1, 1), d), f.x);
  return vec4f(mix(top, bottom, f.y), 1.0);
}
