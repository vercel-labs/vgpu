// Chemistry in each cell: emit, burn, cool, turn spent flame into smoke. Leaves the divergence that the
// expanding gas asks for in `wanted` (per second), and the curl of the flow with its length for the swirl.
import { FireSmokeGrid, FireSmokeGas, FireSmokeEmitter, fireSmokeBurn, fireSmokeCool, fireSmokeEmitterMask } from "../fire-smoke-solver.wgsl";
import { simplexNoise4 } from "../../simplex-noise/simplex-noise.wgsl";
struct Emitters {
  count: u32, time: f32, wicks: u32, wickFuel: f32,
  wickSmoke: f32, wickTemperature: f32, wickUnrest: f32, wickScale: f32,
  items: array<FireSmokeEmitter, 16>,
}
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> medium: FireSmokeGas;
@group(0) @binding(2) var<uniform> emitters: Emitters;
@group(0) @binding(3) var gas: texture_3d<f32>;
@group(0) @binding(4) var velocity: texture_3d<f32>;
@group(0) @binding(5) var<storage, read> open: array<u32>;
@group(0) @binding(6) var gasOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(7) var curlOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> wanted: array<f32>;
// The burning points, and the chains that find the ones near a cell (wicks.wgsl).
@group(0) @binding(9) var<storage, read> points: array<vec4f>;
@group(0) @binding(10) var<storage, read> heads: array<u32>;
@group(0) @binding(11) var<storage, read> following: array<u32>;

fn centre(q: vec3i) -> vec3f {
  let c = clamp(q, vec3i(0), vec3i(grid.size) - 1);
  let a = textureLoad(velocity, c, 0).xyz;
  return 0.5 * (a + vec3f(textureLoad(velocity, c + vec3i(1, 0, 0), 0).x,
    textureLoad(velocity, c + vec3i(0, 1, 0), 0).y, textureLoad(velocity, c + vec3i(0, 0, 1), 0).z));
}
// How strongly the points around the middle of a cell burn here: each reaches one cell each way, fading evenly.
// Added up in whole numbers, 65536 to a strength of 1, so the order of a chain cannot change the sum.
fn wicksAt(q: vec3i) -> f32 {
  let n = vec3i(grid.size) + 1;
  var sum = 0u;
  for (var k = 0; k < 8; k++) {
    let c = q + 1 - vec3i(k & 1, (k >> 1) & 1, k >> 2);
    var i = heads[c.x + n.x * (c.y + n.y * c.z)];
    for (var guard = 0u; i != 0xffffffffu && guard < emitters.wicks; guard++) {
      let point = points[i];
      let near = max(1.0 - abs((point.xyz - grid.origin) / grid.cell - 0.5 - vec3f(q)), vec3f(0.0));
      sum += u32(65536.0 * clamp(point.w, 0.0, 1.0) * near.x * near.y * near.z + 0.5);
      i = following[i];
    }
  }
  return min(f32(sum) / 65536.0, 1.0);
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3u(grid.size);
  if (any(id >= n)) { return; }
  let index = id.x + n.x * (id.y + n.y * id.z);
  let world = grid.origin + (vec3f(id) + 0.5) * grid.cell;
  let dt = grid.dt;
  var s = max(textureLoad(gas, id, 0), vec4f(0.0));
  for (var i = 0u; i < emitters.count; i++) {
    let e = emitters.items[i];
    var m = fireSmokeEmitterMask(e, world);
    if (m <= 0.0) { continue; }
    let noise = simplexNoise4(vec4f(world / max(e.scale, 1e-6), 1.7 * emitters.time), 11u + i);
    m *= mix(1.0, smoothstep(-0.35, 0.45, noise), e.unrest);
    s.z = min(s.z + e.fuel * m * dt, 1.0);
    s.y += e.smoke * m * dt;
    s.x = mix(s.x, max(s.x, e.temperature), 1.0 - exp(-12.0 * m * dt));
  }
  if (emitters.wicks > 0u) {
    var m = wicksAt(vec3i(id));
    if (m > 0.0) {
      let noise = simplexNoise4(vec4f(world / emitters.wickScale, 1.7 * emitters.time), 211u);
      m *= mix(1.0, smoothstep(-0.35, 0.45, noise), emitters.wickUnrest);
      s.z = min(s.z + emitters.wickFuel * m * dt, 1.0);
      s.y += emitters.wickSmoke * m * dt;
      s.x = mix(s.x, max(s.x, emitters.wickTemperature), 1.0 - exp(-12.0 * m * dt));
    }
  }
  // Fuel ignites from the flame beside it or from the emitter's own heat.
  let burnt = fireSmokeBurn(medium, s.z, dt) * smoothstep(250.0, 450.0, s.x);
  s.z -= burnt;
  s.x = min(s.x + medium.heat * burnt, 3000.0);
  let spent = s.w * (1.0 - exp(-dt / medium.flameLife));
  s.w += burnt - spent;
  s.y = (s.y + medium.smokeYield * spent) * exp(-dt / medium.smokeLife);
  s.x = fireSmokeCool(s.x, medium.cooling, dt);
  let fluid = unpack4x8unorm(open[index]).w;
  textureStore(gasOut, id, s * fluid);
  wanted[index] = medium.expansion * burnt / dt;

  let q = vec3i(id);
  let dx = centre(q + vec3i(1, 0, 0)) - centre(q - vec3i(1, 0, 0));
  let dy = centre(q + vec3i(0, 1, 0)) - centre(q - vec3i(0, 1, 0));
  let dz = centre(q + vec3i(0, 0, 1)) - centre(q - vec3i(0, 0, 1));
  let w = vec3f(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x) / (2.0 * grid.cell);
  textureStore(curlOut, id, vec4f(w, length(w)));
}
