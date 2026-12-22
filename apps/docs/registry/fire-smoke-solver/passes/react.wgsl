// Chemistry in each cell: emit, burn, cool, turn spent flame into smoke. Leaves the divergence that the
// expanding gas asks for in `wanted` (per second), and the curl of the flow with its length for the swirl.
import { FireSmokeGrid, FireSmokeGas, FireSmokeEmitter, fireSmokeBurn, fireSmokeCool, fireSmokeEmitterMask } from "../fire-smoke-solver.wgsl";
import { simplexNoise4 } from "../../simplex-noise/simplex-noise.wgsl";
struct Emitters {
  count: u32, time: f32, wicks: u32, wickFuel: f32,
  wickSmoke: f32, wickTemperature: f32, pad0: f32, pad1: f32,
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
// Comes in as what the wicks give each cell (bits of a whole number), leaves as the expansion.
@group(0) @binding(8) var<storage, read_write> wanted: array<f32>;

fn centre(q: vec3i) -> vec3f {
  let c = clamp(q, vec3i(0), vec3i(grid.size) - 1);
  let a = textureLoad(velocity, c, 0).xyz;
  return 0.5 * (a + vec3f(textureLoad(velocity, c + vec3i(1, 0, 0), 0).x,
    textureLoad(velocity, c + vec3i(0, 1, 0), 0).y, textureLoad(velocity, c + vec3i(0, 0, 1), 0).z));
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
    let m = min(f32(bitcast<u32>(wanted[index])) / 65536.0, 1.0);
    s.z = min(s.z + emitters.wickFuel * m * dt, 1.0);
    s.y += emitters.wickSmoke * m * dt;
    s.x = mix(s.x, max(s.x, emitters.wickTemperature), 1.0 - exp(-12.0 * m * dt));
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
