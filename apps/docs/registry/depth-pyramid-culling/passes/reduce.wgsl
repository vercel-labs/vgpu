// Each dispatch reads one complete level and writes a disjoint range after it.
@group(0) @binding(0) var<uniform> level: vec4u;
@group(0) @binding(1) var<storage, read_write> pyramid: array<f32>;
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = (level.xy + 1u) / 2u;
  if (any(id.xy >= size)) { return; }
  let a = 2u * id.xy;
  let b = min(a + 1u, level.xy - 1u);
  let row0 = level.z + a.y * level.x;
  let row1 = level.z + b.y * level.x;
  pyramid[level.w + id.y * size.x + id.x] = max(
    max(pyramid[row0+a.x], pyramid[row0+b.x]),
    max(pyramid[row1+a.x], pyramid[row1+b.x]));
}
