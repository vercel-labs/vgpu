// Embers torn off whatever burns, carried by the gas's own speed.
import { FireSmokeGrid, fireSmokeVelocityUv } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { pcgHash4d } from "../../../pcg-hash/pcg-hash.wgsl";
struct Spark { position: vec3f, age: f32, velocity: vec3f, life: f32 }
struct Tick { dt: f32, seed: u32, wicks: u32, pad: u32 }
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> tick: Tick;
@group(0) @binding(2) var velocity: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<storage, read_write> sparks: array<Spark>;
@group(0) @binding(5) var<storage, read> wicks: array<vec4f>;
// The same sparks for drawing, two texels each: not every device lets a vertex shader read a storage buffer.
// How fast the wood under each of them moves.
@group(0) @binding(7) var<storage, read> owners: array<u32>;
@group(0) @binding(8) var<storage, read> speeds: array<vec4f>;
@group(0) @binding(6) var flight: texture_storage_2d<rgba16float, write>;
fn random(a: u32, b: u32) -> vec4f { return vec4f(pcgHash4d(vec4u(a, tick.seed, b, 0u)) >> vec4u(8u)) / 16777216.0; }
fn wind(p: vec3f) -> vec3f {
  return vec3f(textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 0u), 0.0).x,
    textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 1u), 0.0).y,
    textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 2u), 0.0).z);
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&sparks)) { return; }
  var s = sparks[id.x];
  s.age += tick.dt;
  if (s.age >= s.life) {
    // Try one branch: only a burning one throws a spark, so none fly from cold wood.
    let r = random(id.x, 1u);
    let q = random(id.x, 2u);
    let i = min(u32(r.x * f32(tick.wicks)), tick.wicks - 1u);
    let wick = wicks[i];
    // Wood that comes crashing down throws them by the handful.
    let speed = speeds[owners[i]].xyz;
    let crash = smoothstep(0.6, 3.5, length(speed));
    s = Spark(wick.xyz, 0.0, vec3f(q.x - 0.5, 0.5 + q.y, q.z - 0.5) * (1.3 + 3.2 * crash), 0.0);
    if (r.y < mix(0.035, 0.6, crash) * wick.w) { s.life = mix(0.7, 3.4, r.w * r.w); }
  } else {
    let pull = 1.0 - exp(-4.5 * tick.dt);
    let shake = random(id.x, 3u) - 0.5;
    s.velocity += (wind(s.position) - s.velocity) * pull + (vec3f(0.0, -0.9, 0.0) + 34.0 * shake.xyz) * tick.dt;
    s.position += s.velocity * tick.dt;
    if (s.position.y < 0.01) { s.life = 0.0; }
  }
  sparks[id.x] = s;
  textureStore(flight, vec2u(id.x, 0u), vec4f(s.position, s.age));
  textureStore(flight, vec2u(id.x, 1u), vec4f(s.velocity, s.life));
}
