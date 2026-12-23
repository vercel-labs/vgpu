// Move the points that burn along with the piece of branch each of them sits on.
import { rodPoint, rodCarry } from "../../../breakable-rods/breakable-rods.wgsl";
@group(0) @binding(0) var shown: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> owners: array<u32>;
@group(0) @binding(2) var<storage, read> insides: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> places: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&places)) { return; }
  places[i] = vec4f(rodCarry(rodPoint(shown, owners[i]), insides[i].xyz), insides[i].w);
}
