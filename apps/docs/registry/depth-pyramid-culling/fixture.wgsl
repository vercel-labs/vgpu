@group(0) @binding(0) var<uniform> scene: vec4u;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  if (scene.x != 0u) { return select(0.25, 1.0, p.x >= 960.0); }
  var n = u32(p.x) * 747796405u + u32(p.y) * 2891336453u + scene.y;
  n = (n ^ (n >> 16u)) * 2246822519u;
  return f32(n >> 26u) / 64.0;
}
