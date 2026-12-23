// Two things about the whole recording: the ash's average way through the air, so the loop can glide between its
// frames, and the most ash there ever is here or right beside, so a ray can skip what always stays empty.
import { FireSmokeGrid, fireSmokeVelocityUv } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var velocity: texture_3d<f32>;
@group(0) @binding(2) var gas: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
struct Sum { way: vec3f, weight: f32, most: f32, pad0: f32, pad1: f32, pad2: f32 }
@group(0) @binding(4) var<storage, read_write> sums: array<Sum>;
@group(0) @binding(5) var flow: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var<uniform> begin: u32;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(flow);
  if (any(id >= n)) { return; }
  let uv = (vec3f(id) + 0.5) / vec3f(n);
  let p = grid.origin + uv * grid.size * grid.cell;
  let v = vec3f(textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 0u), 0.0).x,
    textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 1u), 0.0).y,
    textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 2u), 0.0).z);
  // Weighed by the ash: how the clear air beside it moves does not matter.
  let w = min(textureSampleLevel(gas, samp, uv, 0.0).y, 1.0) + 1e-4;
  let i = id.x + n.x * (id.y + n.y * id.z);
  var sum = sums[i];
  if (begin == 1u) { sum = Sum(); }
  sum.way += v * w;
  sum.weight += w;
  // A full cell of this map each way covers how far the small rolls push the ash about.
  for (var k = 0; k < 27; k++) {
    let off = vec3f(vec3i(k % 3, (k / 3) % 3, k / 9) - 1) / vec3f(n);
    sum.most = max(sum.most, textureSampleLevel(gas, samp, uv + off, 0.0).y);
  }
  sums[i] = sum;
  textureStore(flow, id, vec4f(sum.way / sum.weight, sum.most));
}
