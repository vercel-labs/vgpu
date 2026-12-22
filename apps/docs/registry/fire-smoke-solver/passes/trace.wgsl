// First half of a MacCormack step: carry every quantity back along the flow (midpoint rule, linear reads).
import { FireSmokeGrid, FireSmokeGas } from "../fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var velocity: texture_3d<f32>;
@group(0) @binding(2) var gas: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var velocityOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(5) var gasOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var<uniform> medium: FireSmokeGas;

fn speed(p: vec3f) -> vec3f {
  let n = 1.0 / (grid.size + 1.0);
  return vec3f(
    textureSampleLevel(velocity, samp, (p + vec3f(0.5, 0, 0)) * n, 0.0).x,
    textureSampleLevel(velocity, samp, (p + vec3f(0, 0.5, 0)) * n, 0.0).y,
    textureSampleLevel(velocity, samp, (p + vec3f(0, 0, 0.5)) * n, 0.0).z);
}
fn back(p: vec3f, h: f32) -> vec3f {
  return p - h * speed(p - 0.5 * h * speed(p));
}
fn inside(p: vec3f) -> bool { return all(p > vec3f(0.0)) && all(p < grid.size); }
// Air that enters from outside brings the wind's speed. If it kept the speed of the opening it came through,
// a draught would feed itself and blow straight across the box.
fn face(p: vec3f, axis: u32) -> f32 {
  if (!inside(p)) { return medium.wind[axis]; }
  var shift = vec3f(0.0);
  shift[axis] = 0.5;
  return textureSampleLevel(velocity, samp, (p + shift) / (grid.size + 1.0), 0.0)[axis];
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let faces = vec3u(grid.size) + 1u;
  if (any(id >= faces)) { return; }
  let c = vec3f(id);
  let h = grid.dt / grid.cell;
  textureStore(velocityOut, id, vec4f(face(back(c + vec3f(0, 0.5, 0.5), h), 0u),
    face(back(c + vec3f(0.5, 0, 0.5), h), 1u), face(back(c + vec3f(0.5, 0.5, 0), h), 2u), 0.0));
  if (all(id < vec3u(grid.size))) {
    let p = back(c + 0.5, h);
    // Air that enters from outside the box is clean and cold.
    textureStore(gasOut, id, f32(inside(p)) * textureSampleLevel(gas, samp, p / grid.size, 0.0));
  }
}
