// The logs and stones as solid cells, so the flames have to find their way between them.
import { Props } from "../campfire.wgsl";
import { FireSmokeGrid } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> props: Props;
@group(0) @binding(2) var solid: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= vec3u(grid.size))) { return; }
  let p = grid.origin + (vec3f(id) + 0.5) * grid.cell;
  var inside = false;
  for (var i = 0u; i < 8u; i++) {
    let log = props.logs[i];
    let axis = log.b - log.a;
    let t = clamp(dot(p - log.a, axis) / dot(axis, axis), 0.0, 1.0);
    inside = inside || length(p - log.a - axis * t) < log.radius * 0.92;
  }
  for (var i = 0u; i < props.stoneCount; i++) {
    inside = inside || length((p - props.stones[i].center) / props.stones[i].size) < 0.9;
  }
  textureStore(solid, id, vec4f(f32(inside), 0.0, 0.0, 1.0));
}
