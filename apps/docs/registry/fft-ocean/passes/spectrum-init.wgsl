import { TWO_PI, N, GRAVITY, SimParams } from "./params.wgsl";

@group(0) @binding(0) var<storage, read_write> h0: array<vec4f>;
@group(0) @binding(1) var<uniform> sim: SimParams;

fn uhash(x: u32) -> u32 {
  var v = x;
  v ^= v >> 16u;
  v *= 0x7feb352du;
  v ^= v >> 15u;
  v *= 0x846ca68bu;
  v ^= v >> 16u;
  return v;
}

// The cell part of the hash input is below 2.9e6; seeds step it by 0x9e3779b9 (2654435769), so
// seeds 0, 1 and 2 hash disjoint ranges. Seed 0 adds nothing: the example's numbers.
fn rand(seed: vec2u, salt: u32) -> f32 {
  let h = uhash(seed.x * 1973u + seed.y * 9277u + salt * 26699u + 1u + sim.seed * 0x9e3779b9u);
  return f32(h) * (1.0 / 4294967296.0);
}

fn gauss(seed: vec2u) -> vec2f {
  let u1 = max(rand(seed, 0u), 1e-6);
  let u2 = rand(seed, 1u);
  let r = sqrt(-2.0 * log(u1));
  return vec2f(r * cos(TWO_PI * u2), r * sin(TWO_PI * u2));
}

fn phillips(k: vec2f) -> f32 {
  let kmag = length(k);
  if (kmag < 1e-4) { return 0.0; }
  // Outside the band (written so that a NaN edge also gives 0). The default (0, 1e30) keeps all.
  if (!(kmag >= sim.band.x && kmag < sim.band.y)) { return 0.0; }
  let kmag2 = kmag * kmag;
  let bigL = sim.windSpeed * sim.windSpeed / GRAVITY;
  let khat = k / kmag;
  let kdotw = dot(khat, normalize(sim.windDir));

  var ph = sim.amplitude * exp(-1.0 / (kmag2 * bigL * bigL)) / (kmag2 * kmag2);
  ph *= kdotw * kdotw;
  // Default (negative sentinel): patchSize / 2000, the example's expression, so it follows
  // set({ patchSize }).
  var small = sim.patchSize / 2000.0;
  if (sim.smallWaveCutoff >= 0.0) { small = sim.smallWaveCutoff; }
  ph *= exp(-kmag2 * small * small);
  if (kdotw < 0.0) { ph *= 0.07; }
  return ph;
}

@compute @workgroup_size(8, 8)
fn init(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x;
  let z = gid.y;
  if (x >= N || z >= N) { return; }
  let idx = z * N + x;

  let nx = f32(i32(x) - i32(N) / 2);
  let nz = f32(i32(z) - i32(N) / 2);
  let k = TWO_PI * vec2f(nx, nz) / sim.patchSize;

  let phK = phillips(k);
  let phMK = phillips(-k);

  let h0k = sqrt(phK * 0.5) * gauss(vec2u(x, z));
  let mx = (N - x) % N;
  let mz = (N - z) % N;
  let h0mk = sqrt(phMK * 0.5) * gauss(vec2u(mx, mz));

  h0[idx] = vec4f(h0k, vec2f(h0mk.x, -h0mk.y));
}
