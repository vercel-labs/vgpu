// Embers torn off the bed, carried by the gas's own speed.
import { FireSmokeGrid, fireSmokeVelocityUv } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { pcgHash4d } from "../../../pcg-hash/pcg-hash.wgsl";
struct Spark { position: vec3f, age: f32, velocity: vec3f, life: f32 }
struct Tick { dt: f32, seed: u32, pad0: u32, pad1: u32 }
@group(0) @binding(0) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(1) var<uniform> tick: Tick;
@group(0) @binding(2) var velocity: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<storage, read_write> sparks: array<Spark>;
// The same sparks for drawing, two texels each: not every device lets a vertex shader read a storage buffer.
@group(0) @binding(5) var flight: texture_storage_2d<rgba16float, write>;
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
    let r = vec4f(pcgHash4d(vec4u(id.x, tick.seed, 1u, 0u)) >> vec4u(8u)) / 16777216.0;
    let q = vec4f(pcgHash4d(vec4u(id.x, tick.seed, 2u, 0u)) >> vec4u(8u)) / 16777216.0;
    let w = r.x * 6.2831853;
    s.position = vec3f(0.22 * sqrt(r.y) * cos(w), 0.05 + 0.2 * r.z, 0.22 * sqrt(r.y) * sin(w));
    s.velocity = vec3f(q.x - 0.5, 1.2 + 1.4 * q.y, q.z - 0.5);
    s.life = mix(0.5, 2.4, r.w * r.w);
    // Most wait before they fly, so sparks come one by one.
    s.age = -3.5 * q.w;
  }
  if (s.age > 0.0) {
    let pull = 1.0 - exp(-5.0 * tick.dt);
    let shake = vec4f(pcgHash4d(vec4u(id.x, tick.seed, 3u, 0u)) >> vec4u(8u)) / 16777216.0 - 0.5;
    s.velocity += (wind(s.position) - s.velocity) * pull + (vec3f(0, -1.1, 0) + 26.0 * shake.xyz) * tick.dt;
    s.position += s.velocity * tick.dt;
  }
  sparks[id.x] = s;
  textureStore(flight, vec2u(id.x, 0u), vec4f(s.position, s.age));
  textureStore(flight, vec2u(id.x, 1u), vec4f(s.velocity, s.life));
}
