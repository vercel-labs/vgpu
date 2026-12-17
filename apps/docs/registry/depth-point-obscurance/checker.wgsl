@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  return select(1.0, 1.25, (i32(p.x) / 3 + i32(p.y) / 3) % 2 == 0);
}
