@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  let x = i32(p.x);
  let y = i32(p.y);
  if (y < 3) { return 0.0; }
  if (x < 17 && y > 21) { return 0.875; }
  if (x > 63 && y < 42) { return 1.125; }
  return 1.25 + f32(x) / 512.0;
}
