// Push the faces: lift, swirl (vorticity confinement, Fedkiw et al. 2001), emitters and wind.
import { FireSmokeGrid, FireSmokeGas, FireSmokeEmitter, fireSmokeLift, fireSmokeEmitterMask, FIRE_SMOKE_REACH } from "../fire-smoke-solver.wgsl";
struct Emitters {
  count: u32, time: f32, wicks: u32, wickFuel: f32,
  wickSmoke: f32, wickTemperature: f32, wickUnrest: f32, wickScale: f32,
  items: array<FireSmokeEmitter, 16>,
}
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> medium: FireSmokeGas;
@group(0) @binding(2) var<uniform> emitters: Emitters;
@group(0) @binding(3) var velocity: texture_3d<f32>;
@group(0) @binding(4) var gas: texture_3d<f32>;
@group(0) @binding(5) var curl: texture_3d<f32>;
@group(0) @binding(6) var velocityOut: texture_storage_3d<rgba16float, write>;

fn cellAt(q: vec3i) -> vec3i { return clamp(q, vec3i(0), vec3i(grid.size) - 1); }
fn strength(q: vec3i) -> f32 { return textureLoad(curl, cellAt(q), 0).w; }
fn swirl(q: vec3i) -> vec3f {
  let g = vec3f(strength(q + vec3i(1, 0, 0)) - strength(q - vec3i(1, 0, 0)),
    strength(q + vec3i(0, 1, 0)) - strength(q - vec3i(0, 1, 0)),
    strength(q + vec3i(0, 0, 1)) - strength(q - vec3i(0, 0, 1)));
  let w = textureLoad(curl, cellAt(q), 0).xyz;
  return cross(g / (length(g) + 1e-3), w);
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let faces = vec3u(grid.size) + 1u;
  if (any(id >= faces)) { return; }
  let q = vec3i(id);
  let dt = grid.dt;
  var v = textureLoad(velocity, id, 0).xyz;
  let here = textureLoad(gas, cellAt(q), 0);
  let below = textureLoad(gas, cellAt(q - vec3i(0, 1, 0)), 0);
  v.y += dt * 0.5 * (fireSmokeLift(medium, here.x, here.y) + fireSmokeLift(medium, below.x, below.y));
  if (medium.swirl > 0.0) {
    let f = swirl(q);
    v += dt * medium.swirl * grid.cell * 0.5 * (f + vec3f(swirl(q - vec3i(1, 0, 0)).x,
      swirl(q - vec3i(0, 1, 0)).y, swirl(q - vec3i(0, 0, 1)).z));
  }
  let corner = grid.origin + vec3f(id) * grid.cell;
  let h = 0.5 * grid.cell;
  for (var i = 0u; i < emitters.count; i++) {
    let e = emitters.items[i];
    if (e.push <= 0.0) { continue; }
    let m = vec3f(fireSmokeEmitterMask(e, corner + vec3f(0, h, h)),
      fireSmokeEmitterMask(e, corner + vec3f(h, 0, h)), fireSmokeEmitterMask(e, corner + vec3f(h, h, 0)));
    v += (e.velocity - v) * (1.0 - exp(-e.push * dt * m));
  }
  // The wind takes over in a band one eighth of the box wide at its open sides.
  let edge = min(vec3f(id), grid.size - vec3f(id)) / grid.size;
  let band = 1.0 - smoothstep(0.0, 0.125, min(edge.x, edge.z));
  v += (medium.wind - v) * vec3f(1, 0, 1) * (1.0 - exp(-medium.windRate * band * dt));
  // Past a few cells a step the trace jumps over what it should follow, and the gas breaks into a zigzag.
  let limit = FIRE_SMOKE_REACH * grid.cell / dt;
  textureStore(velocityOut, id, vec4f(v * min(1.0, limit / max(length(v), 1e-6)), 0.0));
}
