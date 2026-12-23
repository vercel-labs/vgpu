// Everything as it was built. A pass rather than a write from the CPU, which would jump ahead of the steps already
// encoded in the same frame: those would then break the new rods with the old damage.
import { RodRules, RodState } from "../breakable-rods.wgsl";
@group(0) @binding(0) var<uniform> rules: RodRules;
@group(0) @binding(1) var<storage, read> rest: array<vec4f>;
@group(0) @binding(2) var<storage, read> links: array<u32>;
// Steps to the ground, and the foot they lead to, while everything is whole.
@group(0) @binding(3) var<storage, read> built: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> bonds: array<u32>;
@group(0) @binding(5) var<storage, read_write> strain: array<f32>;
@group(0) @binding(6) var<storage, read_write> steps: array<vec2u>;
@group(0) @binding(7) var<storage, read_write> state: array<RodState>;
@group(0) @binding(8) var<storage, read_write> places: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  var whole = u32(i < links[8u * i + 1u]);
  for (var k = 0u; k < 6u; k++) {
    if (links[8u * i + 2u + k] != 0xffffffffu) { whole |= 2u << k; }
  }
  bonds[i] = whole;
  strain[i] = 0.0;
  steps[i] = built[i];
  places[i] = vec4f(rest[i].xyz, -1.0);
  state[i] = RodState(places[i], vec4f(0.0), vec4f(0.0, 0.0, 0.0, 1.0), vec4f(0.0));
}
