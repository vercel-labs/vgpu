// Demo pass of `blelloch-scan`: writes flags[i] = 1 for the live cells of the grid at `time` (five
// blobs circling the centre, thinned by an integer hash so they look granular), 0 elsewhere.
import { GRID_H, GRID_W } from "./grid.wgsl";

struct Clock { time: f32, _pad0: f32, _pad1: f32, _pad2: f32 }

@group(0) @binding(0) var<uniform> clock: Clock;
@group(0) @binding(1) var<storage, read_write> flags: array<u32>;

fn hash(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return (h >> 22u) ^ h;
}

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= GRID_W * GRID_H) {
    return;
  }
  let cell = vec2f(f32(i % GRID_W), f32(i / GRID_W)) + 0.5;
  let p = cell / f32(GRID_H);
  let t = clock.time * 0.35;
  var field = 0.0;
  for (var k = 0u; k < 5u; k++) {
    let fk = f32(k);
    let orbit = 0.27 + 0.05 * sin(t * 0.6 + fk);
    let angle = fk * 1.2566371 + t * (0.5 + 0.08 * fk);
    let centre = vec2f(0.5) + orbit * vec2f(cos(angle), sin(angle));
    let d = p - centre;
    field += (0.0065 + 0.0015 * fk) / dot(d, d);
  }
  let keep = f32(hash(i) & 1023u) / 1023.0 < 0.72;
  flags[i] = select(0u, 1u, field > 1.0 && keep);
}
