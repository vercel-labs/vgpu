// Second half of a MacCormack step (Selle et al. 2008): carry the result forward again, add half of what
// that lost, and fall back to
// the plain result where that leaves the range the backward trace could see, so no new extremes appear.
import { FireSmokeGrid } from "../fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var velocity: texture_3d<f32>;
@group(0) @binding(2) var gas: texture_3d<f32>;
@group(0) @binding(3) var velocityHat: texture_3d<f32>;
@group(0) @binding(4) var gasHat: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var velocityOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(7) var gasOut: texture_storage_3d<rgba16float, write>;

fn speed(p: vec3f) -> vec3f {
  let n = 1.0 / (grid.size + 1.0);
  return vec3f(
    textureSampleLevel(velocity, samp, (p + vec3f(0.5, 0, 0)) * n, 0.0).x,
    textureSampleLevel(velocity, samp, (p + vec3f(0, 0.5, 0)) * n, 0.0).y,
    textureSampleLevel(velocity, samp, (p + vec3f(0, 0, 0.5)) * n, 0.0).z);
}
fn carry(p: vec3f, h: f32) -> vec3f { return p + h * speed(p + 0.5 * h * speed(p)); }

fn face(id: vec3u, p: vec3f, axis: u32, h: f32) -> f32 {
  let n = 1.0 / (grid.size + 1.0);
  var shift = vec3f(0.0);
  shift[axis] = 0.5;
  let hat = textureLoad(velocityHat, id, 0)[axis];
  let start = carry(p, -h);
  if (any(start <= vec3f(0.0)) || any(start >= grid.size)) { return hat; }
  let there = textureSampleLevel(velocityHat, samp, (carry(p, h) + shift) * n, 0.0)[axis];
  let value = hat + 0.5 * (textureLoad(velocity, id, 0)[axis] - there);
  let origin = vec3i(floor(start + shift - 0.5));
  var low = 1e9;
  var high = -1e9;
  let top = vec3i(grid.size);
  for (var i = 0; i < 8; i++) {
    let q = clamp(origin + vec3i(i & 1, (i >> 1) & 1, i >> 2), vec3i(0), top);
    let v = textureLoad(velocity, q, 0)[axis];
    low = min(low, v);
    high = max(high, v);
  }
  return select(hat, value, value >= low && value <= high);
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= vec3u(grid.size) + 1u)) { return; }
  let c = vec3f(id);
  let h = grid.dt / grid.cell;
  textureStore(velocityOut, id, vec4f(
    face(id, c + vec3f(0, 0.5, 0.5), 0u, h),
    face(id, c + vec3f(0.5, 0, 0.5), 1u, h),
    face(id, c + vec3f(0.5, 0.5, 0), 2u, h), 0.0));
  if (all(id < vec3u(grid.size))) {
    let p = c + 0.5;
    let start = carry(p, -h);
    var value = vec4f(0.0);
    if (all(start > vec3f(0.0)) && all(start < grid.size)) {
      let there = textureSampleLevel(gasHat, samp, carry(p, h) / grid.size, 0.0);
      let hat = textureLoad(gasHat, id, 0);
      value = hat + 0.5 * (textureLoad(gas, id, 0) - there);
      let origin = vec3i(floor(start - 0.5));
      var low = vec4f(1e9);
      var high = vec4f(-1e9);
      let top = vec3i(grid.size) - 1;
      for (var i = 0; i < 8; i++) {
        let q = clamp(origin + vec3i(i & 1, (i >> 1) & 1, i >> 2), vec3i(0), top);
        let v = textureLoad(gas, q, 0);
        low = min(low, v);
        high = max(high, v);
      }
      value = select(hat, value, (value >= low) & (value <= high));
    }
    textureStore(gasOut, id, value);
  }
}
