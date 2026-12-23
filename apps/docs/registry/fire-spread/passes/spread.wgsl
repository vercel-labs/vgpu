// Step every point, and write it twice: as a wick for the solver, and as a texel for shaders that draw the surface.
import { FireSpreadRules, fireSpreadStep, fireSpreadTexel } from "../fire-spread.wgsl";
import { FireSmokeGrid, fireSmokeUv } from "../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { pcgHash, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var<uniform> rules: FireSpreadRules;
@group(0) @binding(1) var<uniform> grid: FireSmokeGrid;
// Balls set alight in this step: centre and radius.
@group(0) @binding(2) var<uniform> sparks: array<vec4f, 8>;
@group(0) @binding(3) var gas: texture_3d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var<storage, read> points: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> states: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> wicks: array<vec4f>;
@group(0) @binding(8) var shown: texture_storage_2d<rgba16float, write>;
// Eight neighbours a point: index, then distance in metres as bits.
@group(0) @binding(10) var before: texture_2d<f32>;
@group(0) @binding(9) var<storage, read> links: array<vec2u>;
fn heatAt(place: vec3f) -> f32 {
  let uv = fireSmokeUv(grid, place);
  let inside = all(uv > vec3f(0.0)) && all(uv < vec3f(1.0));
  return select(0.0, textureSampleLevel(gas, samp, uv, 0.0).x, inside);
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + 64u * groups.x * id.y;
  if (i >= rules.count) { return; }
  let place = points[i].xyz;
  var state = states[i];
  // A state of zeros is a point that was never touched: fresh, cold, with its own number.
  if (state.w == 0.0) { state = vec4f(0.0, 1.0, 0.0, max(pcgHashToUnit(pcgHash(i + 1u)), 1e-3)); }
  // The gas here, or just off the surface when this point sits on something solid.
  var around = heatAt(place);
  for (var k = 0u; k < 6u; k++) {
    var off = vec3f(0.0);
    off[k >> 1u] = select(-1.5, 1.5, (k & 1u) == 1u) * grid.cell;
    around = max(around, 0.8 * heatAt(place + off));
  }
  // Fresh air is drawn in where a flame starts, so the gas there is cold: a burning edge warms the surface
  // beside it by touch instead.
  var touch = state.z;
  for (var k = 0u; k < 8u && rules.fresh == 0.0; k++) {
    let link = links[8u * i + k];
    if (link.x == 0xffffffffu) { break; }
    touch = max(touch, textureLoad(before, fireSpreadTexel(link.x), 0).z * exp(-bitcast<f32>(link.y) / max(rules.reach, 1e-6)));
  }
  for (var k = 0u; k < rules.sparks; k++) {
    if (distance(place, sparks[k].xyz) < sparks[k].w) { state.x = max(state.x, rules.ignition + 400.0); }
  }
  state = fireSpreadStep(state, around, touch, rules);
  states[i] = state;
  // points.w is how much this point gives when it burns: thin twigs less than logs.
  wicks[i] = vec4f(place, state.z * clamp(points[i].w, 0.0, 1.0));
  textureStore(shown, fireSpreadTexel(i), state);
}
