struct Picture { width: u32, encode: u32 }
@group(0) @binding(0) var<storage, read> mean: array<vec4f>;
@group(0) @binding(1) var<uniform> picture: Picture;
@fragment fn fs_main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2u(at.xy);
  let c = mean[p.x + p.y * picture.width].rgb;
  let shown = c * (1.0 + c / 16.0) / (1.0 + c);
  let srgb = select(12.92 * shown, 1.055 * pow(shown, vec3f(1.0 / 2.4)) - 0.055, shown > vec3f(0.0031308));
  return vec4f(select(shown, srgb, picture.encode == 1u), 1.0);
}
