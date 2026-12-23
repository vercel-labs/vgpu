// What still stands. `snap` cuts joints and ties that are used up or were strained too far; `hold` then counts,
// point by point, how many steps along whole wood lead to the ground. A part that was cut off finds no way down:
// its count climbs with every pass until it reaches the limit, and it falls.
import { RodRules } from "../breakable-rods.wgsl";
@group(0) @binding(0) var<uniform> rules: RodRules;
@group(0) @binding(1) var<storage, read> rest: array<vec4f>;
// Eight a point: first and last point of its rod, then up to six points of other rods it is tied to.
@group(0) @binding(2) var<storage, read> links: array<u32>;
// Bit 0: joined to the next point. Bits 1 to 6: its ties.
@group(0) @binding(3) var<storage, read_write> bonds: array<u32>;
@group(0) @binding(4) var<storage, read> strength: array<f32>;
@group(0) @binding(5) var<storage, read> places: array<vec4f>;
// Steps to the ground, and the foot they lead to.
@group(0) @binding(6) var<storage, read> stepsIn: array<vec2u>;
@group(0) @binding(7) var<storage, read_write> stepsOut: array<vec2u>;
// How hard each joint was bent since the last look.
@group(0) @binding(8) var<storage, read_write> strain: array<f32>;
const NONE = 0xffffffffu;
// Reached out too far, rather than cut off: the rod breaks where what holds it ends.
const FAR = vec2u(NONE, 1u);

fn sound(i: u32, j: u32) -> f32 { return 0.2 + 0.8 * clamp(min(strength[i], strength[j]), 0.0, 1.0); }
@compute @workgroup_size(64) fn snap(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  var whole = bonds[i];
  if ((whole & 1u) == 1u) {
    let a = stepsIn[i];
    let b = stepsIn[i + 1u];
    let over = (all(a == FAR) && b.x != NONE) || (all(b == FAR) && a.x != NONE);
    if (over || strength[i] <= 0.0 || strain[i] > rules.bend * sound(i, i + 1u)) { whole &= ~1u; }
  }
  for (var k = 0u; k < 6u; k++) {
    let j = links[8u * i + 2u + k];
    if (j == NONE || (whole & (2u << k)) == 0u) { continue; }
    let far = distance(places[i].xyz, places[j].xyz) - distance(rest[i].xyz, rest[j].xyz);
    if (strength[i] <= 0.0 || strength[j] <= 0.0 || far > rules.slack * sound(i, j)) { whole &= ~(2u << k); }
  }
  bonds[i] = whole;
  strain[i] = 0.0;
}

@compute @workgroup_size(64) fn hold(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  let own = stepsIn[i];
  // Fallen once, fallen for good. And a foot stands whatever happens above it.
  if (own.x == NONE || own.x == 0u) { stepsOut[i] = own; return; }
  var best = vec2u(NONE, 0u);
  let whole = bonds[i];
  if ((whole & 1u) == 1u) { best = stepsIn[i + 1u]; }
  if (i > links[8u * i] && (bonds[i - 1u] & 1u) == 1u) {
    let other = stepsIn[i - 1u];
    if (other.x < best.x) { best = other; }
  }
  for (var k = 0u; k < 6u; k++) {
    if ((whole & (2u << k)) == 0u) { continue; }
    let other = stepsIn[links[8u * i + 2u + k]];
    if (other.x < best.x) { best = other; }
  }
  // Weak wood cannot reach out as far.
  let reach = rules.overhang * (0.4 + 0.6 * clamp(strength[i], 0.0, 1.0));
  if (best.x >= rules.limit) { stepsOut[i] = vec2u(NONE, 0u); return; }
  if (distance(rest[i].xz, rest[best.y].xz) > reach) { stepsOut[i] = FAR; return; }
  stepsOut[i] = vec2u(best.x + 1u, best.y);
}
