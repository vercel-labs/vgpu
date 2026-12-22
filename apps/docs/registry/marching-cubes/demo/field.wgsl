struct Motion { time: f32, }
@group(0) @binding(0) var<uniform> motion: Motion;
@group(0) @binding(1) var<storage, read_write> field: array<f32>;

fn blob(p: vec3f, radius: f32) -> f32 {
  return exp(-dot(p, p) / (radius * radius));
}

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&field)) { return; }
  let p = vec3f(vec3u(id.x % 41u, id.x / 41u % 29u, id.x / (41u * 29u))) - vec3f(20, 14, 14);
  let t = motion.time;
  field[id.x] = blob(p - vec3f(-8, 1 + 2 * sin(t), 0), 7.0)
              + blob(p - vec3f(3 + 3 * sin(t), -3, 2), 5.8)
              + blob(p - vec3f(10, 4 + 2 * sin(t * 1.3), -1), 4.8)
              + blob(p - vec3f(14, -6, 1 + 3 * cos(t)), 2.3);
}
