export fn shown(light: vec3f, encode: u32) -> vec4f {
  let c = max(light, vec3f(0.0)) / 3.14159265;
  let s = c * (1.0 + c / 12.0) / (1.0 + c);
  let srgb = select(12.92 * s, 1.055 * pow(s, vec3f(1.0 / 2.4)) - 0.055, s > vec3f(0.0031308));
  return vec4f(select(s, srgb, encode == 1u), 1.0);
}
