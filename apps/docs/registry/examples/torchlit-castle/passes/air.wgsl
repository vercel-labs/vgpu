// Dust in the air: a small incompressible fluid that falling stones stir, feed and push. Torches warm
// it, so it rises, and light reaches it through real shadows.
import { Body, FIRE, Frame, KEY, Lamp, Pose, TO_KEY, BALL, TORCH, random, seed, sky } from "../shared.wgsl";
import { RefitBvhNode } from "../../../refit-bvh/refit-bvh.wgsl";
import { occluded } from "../rays.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> previous: array<Pose>;
@group(0) @binding(3) var<storage, read> nodes: array<RefitBvhNode>;
@group(0) @binding(4) var<storage, read> order: array<u32>;
@group(0) @binding(5) var<storage, read> lamps: array<Lamp>;
@group(1) @binding(0) var<storage, read_write> drops: array<atomic<i32>>; // mass, momentum xyz, heat, stirred mass
@group(1) @binding(1) var<storage, read_write> pressure: array<f32>;
@group(1) @binding(2) var<storage, read_write> divergence: array<f32>;
@group(1) @binding(3) var<storage, read_write> lit: array<vec4f>;
@group(1) @binding(4) var air: texture_3d<f32>;
@group(1) @binding(5) var nextAir: texture_storage_3d<rgba16float, write>;
@group(1) @binding(6) var lightVolume: texture_storage_3d<rgba16float, write>;
@group(1) @binding(7) var linear: sampler;
@group(1) @binding(8) var grain: texture_storage_3d<rgba8unorm, write>;

override WIDE: i32 = 96;
override TALL: i32 = 40;
fn grid() -> vec3i { return vec3i(WIDE, TALL, WIDE); }
const FIXED = 512.0;
fn slot(c: vec3i) -> u32 { return u32(c.x + WIDE * (c.y + TALL * c.z)); }
fn inside(c: vec3i) -> bool { return all(c >= vec3i(0)) && all(c < grid()); }
fn centre(c: vec3i) -> vec3f { return vec3f(-0.5 * f32(WIDE), 0.0, -0.5 * f32(WIDE)) * frame.cell + (vec3f(c) + 0.5) * frame.cell; }

@compute @workgroup_size(64) fn clearDrops(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < arrayLength(&drops)) { atomicStore(&drops[id.x], 0); }
}

@compute @workgroup_size(64) fn drop(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i == 0u || i >= frame.count || frame.dt <= 0.0) { return; }
  let b = bodies[i];
  let half = b.half;
  let volume = select(8.0 * half.x * half.y * half.z, 4.19 * b.round * b.round * b.round, b.round > 0.0);
  if (volume > 40.0) { return; } // the terrace
  let p = b.at;
  let v = clamp((p - previous[i].at.xyz) / frame.dt, vec3f(-40.0), vec3f(40.0));
  let stir = volume * smoothstep(1.4, 8.0, length(v)) * select(1.0, 0.1, b.material == BALL);
  let warm = select(0.0, 0.10 * b.heat, b.material == TORCH);
  let g = p / frame.cell + vec3f(0.5 * f32(WIDE), 0.0, 0.5 * f32(WIDE)) - 0.5;
  let base = vec3i(floor(g));
  let f = g - floor(g);
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1u) & 1, k >> 2u);
    let c = base + o;
    if (!inside(c)) { continue; }
    let w = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y)) * mix(1.0 - f.z, f.z, f32(o.z));
    let s = slot(c) * 6u;
    let m = volume * w * FIXED;
    atomicAdd(&drops[s], i32(m));
    atomicAdd(&drops[s + 1u], i32(m * v.x));
    atomicAdd(&drops[s + 2u], i32(m * v.y));
    atomicAdd(&drops[s + 3u], i32(m * v.z));
    atomicAdd(&drops[s + 4u], i32(warm * w * FIXED));
    atomicAdd(&drops[s + 5u], i32(stir * w * FIXED));
  }
}

// Carry air and dust along, then let the bodies drag, feed and warm them.
@compute @workgroup_size(4, 4, 4) fn carry(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!inside(c)) { return; }
  let here = textureLoad(air, c, 0);
  let origin = (vec3f(c) + 0.5 - here.xyz * frame.airDt / frame.cell) / vec3f(grid());
  var a = textureSampleLevel(air, linear, origin, 0.0);
  if (any(origin < vec3f(0.0)) || any(origin > vec3f(1.0)) || frame.fresh == 1u) { a = vec4f(0.0); }
  let s = slot(c) * 6u;
  let mass = f32(atomicLoad(&drops[s])) / FIXED;
  if (mass > 0.0005) {
    let v = vec3f(f32(atomicLoad(&drops[s + 1u])), f32(atomicLoad(&drops[s + 2u])), f32(atomicLoad(&drops[s + 3u]))) / FIXED / mass;
    let fill = clamp(mass / (frame.cell * frame.cell * frame.cell), 0.0, 1.0);
    a = vec4f(mix(a.xyz, v, 1.0 - exp(-fill * 26.0 * frame.airDt)), a.w);
    a.y += f32(atomicLoad(&drops[s + 4u])) / FIXED * 5.5 * frame.airDt * smoothstep(0.0, 0.05, a.w + 0.02);
    a.w += f32(atomicLoad(&drops[s + 5u])) / FIXED * 9.0 * frame.airDt;
  }
  a.w = min(a.w, 1.6) * exp(-0.16 * frame.airDt);
  a = vec4f(a.xyz * exp(-0.35 * frame.airDt), a.w);
  if (c.y == 0) { a.y = max(a.y, 0.0); }
  textureStore(nextAir, c, a);
}

fn windAt(c: vec3i) -> vec3f {
  let k = clamp(c, vec3i(0), grid() - 1);
  var v = textureLoad(air, k, 0).xyz;
  if (c.y < 0) { v.y = -v.y; }
  return v;
}
@compute @workgroup_size(4, 4, 4) fn diverge(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!inside(c)) { return; }
  let d = windAt(c + vec3i(1, 0, 0)).x - windAt(c - vec3i(1, 0, 0)).x + windAt(c + vec3i(0, 1, 0)).y - windAt(c - vec3i(0, 1, 0)).y
    + windAt(c + vec3i(0, 0, 1)).z - windAt(c - vec3i(0, 0, 1)).z;
  divergence[slot(c)] = 0.5 * d;
  pressure[slot(c)] *= 0.8;
}
fn pushAt(c: vec3i) -> f32 {
  if (c.y < 0) { return pressure[slot(vec3i(c.x, 0, c.z))]; }
  if (!inside(c)) { return 0.0; }
  return pressure[slot(c)];
}
override PARITY: u32 = 0u;
@compute @workgroup_size(4, 4, 4) fn relax(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!inside(c) || (u32(c.x + c.y + c.z) & 1u) != PARITY) { return; }
  let sum = pushAt(c + vec3i(1, 0, 0)) + pushAt(c - vec3i(1, 0, 0)) + pushAt(c + vec3i(0, 1, 0)) + pushAt(c - vec3i(0, 1, 0)) + pushAt(c + vec3i(0, 0, 1)) + pushAt(c - vec3i(0, 0, 1));
  let i = slot(c);
  pressure[i] = mix(pressure[i], (sum - divergence[i]) / 6.0, 1.5);
}
@compute @workgroup_size(4, 4, 4) fn project(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!inside(c)) { return; }
  let a = textureLoad(air, c, 0);
  let g = 0.5 * vec3f(pushAt(c + vec3i(1, 0, 0)) - pushAt(c - vec3i(1, 0, 0)), pushAt(c + vec3i(0, 1, 0)) - pushAt(c - vec3i(0, 1, 0)), pushAt(c + vec3i(0, 0, 1)) - pushAt(c - vec3i(0, 0, 1)));
  textureStore(nextAir, c, vec4f(clamp(a.xyz - g, vec3f(-30.0), vec3f(30.0)), a.w));
}

/** The luminance a torch gives a point in the air when nothing is in between. */
fn strength(lamp: Lamp, p: vec3f) -> f32 {
  let d = lamp.at - p;
  return lamp.power / max(dot(d, d), 0.7);
}
// Light reaching each cell of air. A quarter of the cells are refreshed a frame.
@compute @workgroup_size(4, 4, 4) fn illuminate(@builtin(global_invocation_id) id: vec3u) {
  let c = vec3i(id);
  if (!inside(c)) { return; }
  let i = slot(c);
  var light = lit[i];
  if (frame.fresh == 1u) { light = vec4f(0.0); }
  let turn = select(frame.index, frame.index / 2u, frame.low == 1u); // at low quality this runs every other frame
  if ((u32(c.x + c.z * 2) + u32(c.y) * 3u + turn) % 4u == 0u) {
    var rng = seed(vec2u(id.x + id.y * 256u, id.z), frame.index);
    let p = centre(c) + (vec3f(random(&rng), random(&rng), random(&rng)) - 0.5) * frame.cell;
    var now = sky(vec3f(0.0, 1.0, 0.0)) * 0.55 + sky(vec3f(-0.7, 0.1, -0.7)) * 0.25;
    if (!occluded(&nodes, &order, &bodies, p, TO_KEY, 120.0, 0u)) { now += KEY * 0.28; }
    // As in light.wgsl: one torch, picked by its share of what they all give.
    var sum = 0.0;
    var sums: array<f32, 16>;
    for (var k = 0u; k < frame.torches.y; k++) {
      sum += strength(lamps[k], p);
      if (k % 8u == 7u) { sums[k / 8u] = sum; }
    }
    if (sum > 0.0) {
      let pick = random(&rng) * sum;
      var k = 0u;
      var passed = 0.0;
      while (k + 8u < frame.torches.y && sums[k / 8u] <= pick) {
        passed = sums[k / 8u];
        k += 8u;
      }
      for (; k + 1u < frame.torches.y; k++) {
        passed += strength(lamps[k], p);
        if (passed > pick) { break; }
      }
      let lamp = lamps[k];
      let d = lamp.at - p;
      let far = length(d);
      if (!occluded(&nodes, &order, &bodies, p, d / far, far - 0.4, frame.torches.x + k)) { now += FIRE * min(sum, 6.0) * 0.25; }
    }
    light = vec4f(mix(light.rgb, now, select(0.10, 1.0, light.a == 0.0)), 1.0);
    lit[i] = light;
  }
  textureStore(lightVolume, c, light);
}

// Tileable detail, baked once: its height, and its slope for the stone's bumps.
fn lattice(p: vec3i, period: i32) -> f32 {
  let q = vec3u((p % period + period) % period);
  var h = q.x * 374761393u + q.y * 668265263u + q.z * 2147483647u + u32(period) * 1274126177u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return f32((h ^ (h >> 16u)) & 65535u) / 65535.0;
}
fn wave(p: vec3f, period: i32) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let x0 = mix(mix(lattice(i, period), lattice(i + vec3i(1, 0, 0), period), u.x), mix(lattice(i + vec3i(0, 1, 0), period), lattice(i + vec3i(1, 1, 0), period), u.x), u.y);
  let x1 = mix(mix(lattice(i + vec3i(0, 0, 1), period), lattice(i + vec3i(1, 0, 1), period), u.x), mix(lattice(i + vec3i(0, 1, 1), period), lattice(i + vec3i(1, 1, 1), period), u.x), u.y);
  return mix(x0, x1, u.z);
}
fn detail(p: vec3f) -> f32 { return 0.5 * wave(p * 6.0, 6) + 0.27 * wave(p * 12.0, 12) + 0.15 * wave(p * 24.0, 24) + 0.08 * wave(p * 32.0, 32); }
@compute @workgroup_size(4, 4, 4) fn bakeGrain(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / 64.0;
  let e = vec2f(0.5 / 64.0, 0.0);
  let slope = 64.0 * vec3f(detail(p + e.xyy) - detail(p - e.xyy), detail(p + e.yxy) - detail(p - e.yxy), detail(p + e.yyx) - detail(p - e.yyx));
  textureStore(grain, id, vec4f(detail(p), 0.5 + slope / 24.0));
}
