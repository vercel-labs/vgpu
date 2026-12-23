// Publish where every point is: as buffers for other passes, and as a texture that vertex shaders can read.
import { RodRules, RodState, rodTexel } from "../breakable-rods.wgsl";
@group(0) @binding(0) var<uniform> rules: RodRules;
@group(0) @binding(1) var<storage, read> bonds: array<u32>;
@group(0) @binding(2) var<storage, read> state: array<RodState>;
@group(0) @binding(3) var<storage, read_write> places: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> speeds: array<vec4f>;
@group(0) @binding(5) var shown: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  let own = state[i];
  places[i] = own.place;
  speeds[i] = own.speed;
  let at = rodTexel(i);
  textureStore(shown, at, vec4f(own.place.xyz, f32(bonds[i] & 1u)));
  textureStore(shown, at + vec2u(0u, 1u), own.turn);
}
