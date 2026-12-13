// Light projected through a pierced screen. Eightfold repetition around each rosette.
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = pixel.xy / 512.0 - 0.5;
  let q = mat2x2f(0.96, 0.28, -0.28, 0.96) * p * 3.8;
  let cell = fract(q + 0.5) - 0.5;
  let u = max(abs(cell.x), abs(cell.y));
  let v = min(abs(cell.x), abs(cell.y));
  let folded = vec2f(max(u, (u + v) * 0.707107), min(v, (u - v) * 0.707107));
  let star = min(u, (u + v) * 0.707107);
  let petal = length((folded - vec2f(0.327, 0.0)) / vec2f(0.133, 0.075));
  let diagonal = abs(u + v - 0.72) < 0.024;
  let frame = abs(star - 0.177) < 0.024 || abs(petal - 1.0) < 0.22 || diagonal;
  return vec4f(select(1.0, 0.25, frame));
}
