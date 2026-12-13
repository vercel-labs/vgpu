// A row of arches projected diagonally across the receiver. The tops are farther from it.
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = pixel.xy / 1536.0;
  let p = vec2f(uv.x + 0.35 * uv.y, uv.y - 0.13 * uv.x);
  let x = (fract((p.x - 0.03) / 0.285) - 0.5) * 0.285;
  let arch = vec2f(x, min(p.y - 0.385, 0.0));
  let cap = abs(p.y - 0.385) < 0.013 && abs(x) > 0.094;
  let base = abs(p.y - 0.636) < 0.017 && abs(x) > 0.098;
  let wall = (length(arch) > 0.113 || cap || base) && p.y < 0.653;
  let depth = clamp(4.0 + 8.0 * (p.y - 0.16), 4.0, 7.97);
  return vec4f(select(12.0, depth, wall));
}
