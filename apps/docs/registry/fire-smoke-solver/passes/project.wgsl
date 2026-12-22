// Subtract the pressure difference across each face; nothing passes a closed one.
import { FireSmokeLevel } from "./grid-level.wgsl";
@group(0) @binding(0) var<uniform> level: FireSmokeLevel;
@group(0) @binding(1) var velocity: texture_3d<f32>;
@group(0) @binding(2) var<storage, read> open: array<u32>;
@group(0) @binding(3) var<storage, read> pressure: array<f32>;
@group(0) @binding(4) var velocityOut: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = level.size;
  if (any(id > n)) { return; }
  var v = textureLoad(velocity, id, 0).xyz;
  let stride = vec3u(1u, n.x, n.x * n.y);
  for (var a = 0u; a < 3u; a++) {
    var q = id;
    // Faces past the last cell on the other two axes do not exist; keep their neighbour's value.
    let b = (a + 1u) % 3u;
    let c = (a + 2u) % 3u;
    q[b] = min(q[b], n[b] - 1u);
    q[c] = min(q[c], n[c] - 1u);
    if (any(q != id)) { v[a] = textureLoad(velocity, q, 0)[a]; }
    var i = q.x + n.x * (q.y + n.y * q.z);
    if (q[a] == 0u) {
      v[a] = select(v[a] - 2.0 * pressure[i], 0.0, (level.closed & (1u << (2u * a))) != 0u);
    } else if (q[a] == n[a]) {
      i -= stride[a];
      v[a] = select(v[a] + 2.0 * pressure[i], 0.0, (level.closed & (2u << (2u * a))) != 0u);
    } else {
      v[a] = select(0.0, v[a] - (pressure[i] - pressure[i - stride[a]]), unpack4x8unorm(open[i])[a] > 0.0);
    }
  }
  textureStore(velocityOut, id, vec4f(v, 0.0));
}
