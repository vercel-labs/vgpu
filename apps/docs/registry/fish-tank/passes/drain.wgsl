@group(0) @binding(0) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> velocities: array<vec4f>;
struct Clock { time: f32 }
@group(0) @binding(2) var<uniform> clock: Clock;

// Return particles from the gravel bed to the lip of the filter.
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions) || positions[i].y > 0.6) { return; }
  let a = f32(i) * 2.39996;
  let offset = vec2f(cos(a), sin(a)) * sqrt(fract(f32(i) * 0.317)) * 0.88;
  positions[i] = vec4f(2 + offset.x, 14, 2.5 + offset.y, 0);
  velocities[i] = vec4f(2.2 + sin(clock.time * 3), -5, 0, 0);
}
