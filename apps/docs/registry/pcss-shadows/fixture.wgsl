@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let d = select(select(9.0, 4.0, p.y < 11.0), 2.0, p.x < 14.0);
  return vec4f(d);
}
