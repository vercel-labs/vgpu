// How open each face is, from the solid the caller drew (red above one half is solid), then averaged down
// the stack of grids: a coarse face is as open as the four fine faces it covers.
import { FireSmokeLevel, fireSmokeCell } from "./grid-level.wgsl";
@group(0) @binding(0) var<uniform> level: FireSmokeLevel;
@group(0) @binding(1) var solid: texture_3d<f32>;
@group(0) @binding(2) var<storage, read_write> open: array<u32>;
fn gasAt(q: vec3i) -> f32 { return f32(textureLoad(solid, max(q, vec3i(0)), 0).x < 0.5); }
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= level.coarse)) { return; }
  let i = fireSmokeCell(level.coarse, level.coarseOffset, id);
  let q = vec3i(id);
  if (level.colour == 0u) {
    let here = gasAt(q);
    open[i] = pack4x8unorm(vec4f(here * gasAt(q - vec3i(1, 0, 0)), here * gasAt(q - vec3i(0, 1, 0)),
      here * gasAt(q - vec3i(0, 0, 1)), here));
    return;
  }
  var sum = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let c = vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u);
    let fine = unpack4x8unorm(open[fireSmokeCell(level.size, level.offset, 2u * id + c)]);
    sum += vec4f(fine.xyz * vec3f(vec3u(2u) - 2u * c), fine.w);
  }
  open[i] = pack4x8unorm(sum * 0.125 + vec4f(0, 0, 0, 0.499 / 255.0 * f32(sum.w > 0.0)));
}
