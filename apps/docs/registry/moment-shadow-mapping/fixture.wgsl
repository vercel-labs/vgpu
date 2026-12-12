@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let z = select(select(0.875, 0.5, p.y < 9.0), 0.125, p.x < 6.0);
  return vec4f(z, 0.0, 0.0, 1.0);
}
