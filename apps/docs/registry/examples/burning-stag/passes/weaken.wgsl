// How much of each piece of branch is left, from the points that burn on it.
import { fireSpreadTexel } from "../../../fire-spread/fire-spread.wgsl";
import { pcgHash, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
// fresh: 1 in the first step of a new stag, when the picture of the fire is still the old one.
struct Now { count: u32, fresh: u32 }
@group(0) @binding(0) var<uniform> now: Now;
@group(0) @binding(1) var state: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> watch: array<vec4u>;
@group(0) @binding(3) var<storage, read> rest: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> strength: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= now.count) { return; }
  if (now.fresh == 1u) { strength[i] = 1.0; return; }
  var fuel = 0.0;
  for (var k = 0u; k < 4u; k++) { fuel += 0.25 * textureLoad(state, fireSpreadTexel(watch[i][k]), 0).y; }
  // Charcoal keeps its shape, so most of a branch only turns brittle. It burns through at a few weak spots, and
  // in the legs, which carry the rest. Twigs go before thick wood.
  let own = pcgHashToUnit(pcgHash(i + 9001u));
  let spot = pcgHashToUnit(pcgHash(i + 4001u));
  let carries = 1.0 - smoothstep(0.55, 0.95, rest[i].y);
  let twig = 1.0 - smoothstep(0.004, 0.013, rest[i].w);
  let limit = 0.06 + 0.22 * own * own + 0.30 * twig;
  strength[i] = select(max(fuel, 0.15), (fuel - limit) / (1.0 - limit), spot < mix(0.12, 0.5, carries));
}
