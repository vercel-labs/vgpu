// Move what has come loose. Every unbroken piece of a rod is one rigid body: the forces on its points add up to a
// push and a twist, and Newton's and Euler's laws do the rest. Where points come close they push each other apart
// like springs with dampers, and rub (Cundall & Strack 1979, on the GPU as in Harada 2007). Ties are springs too.
// A joint breaks where the forces on its piece bend it further than it can take.
import { RodRules, RodState, rodTurn } from "../breakable-rods.wgsl";
import { pcgHash } from "../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var<uniform> rules: RodRules;
// w: radius.
@group(0) @binding(1) var<storage, read> rest: array<vec4f>;
@group(0) @binding(2) var<storage, read> links: array<u32>;
@group(0) @binding(3) var<storage, read> bonds: array<u32>;
@group(0) @binding(4) var<storage, read> steps: array<vec2u>;
@group(0) @binding(5) var<storage, read> stateIn: array<RodState>;
@group(0) @binding(6) var<storage, read_write> stateOut: array<RodState>;
// Chains of points that share a cube of space: the next one, and which cube.
@group(0) @binding(7) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(8) var<storage, read_write> following: array<vec2u>;
@group(0) @binding(9) var<storage, read> firsts: array<u32>;
@group(0) @binding(10) var<storage, read> chains: array<vec2u>;
// Metres per second squared: every point weighs the same, so force and acceleration are one number.
@group(0) @binding(11) var<storage, read_write> pushes: array<vec4f>;
@group(0) @binding(12) var<storage, read> forces: array<vec4f>;
// The hardest each joint was bent since joints were last checked.
@group(0) @binding(13) var<storage, read_write> strain: array<f32>;
const NONE = 0xffffffffu;
const CHAINS = 16384u;
// Springs and dampers as strong as the small steps allow: the share of an overlap, and of a speed, that goes in one
// step. Points with many springs share it out, by the larger number of the two they join, so both ends always feel
// the same force and nothing overshoots.
const TOUCH = vec2f(0.35, 0.25);
const GROUND = vec2f(0.25, 0.35);
const TIE = vec2f(0.20, 0.25);

fn cubeOf(p: vec3f) -> vec3i { return vec3i(floor(p / rules.gap)); }
fn nameOf(q: vec3i) -> u32 { return (u32(q.x) & 1023u) | ((u32(q.y) & 1023u) << 10u) | ((u32(q.z) & 1023u) << 20u); }

@compute @workgroup_size(64) fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < CHAINS) { atomicStore(&heads[id.x], NONE); }
}
@compute @workgroup_size(64) fn sort(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  let name = nameOf(cubeOf(stateIn[i].place.xyz));
  following[i] = vec2u(atomicExchange(&heads[pcgHash(name) % CHAINS], i), name);
}

// A spring with its damper along `away`, only ever pushing, and friction across it.
fn touch(overlap: f32, away: vec3f, speed: vec3f, strong: vec2f) -> vec3f {
  let hold = strong / vec2f(rules.dt * rules.dt, rules.dt);
  let closing = dot(speed, away);
  let press = max(hold.x * overlap - hold.y * closing, 0.0);
  let slide = speed - away * closing;
  let pace = length(slide);
  return away * press - slide / max(pace, 1e-6) * min(rules.grip * press, hold.y * pace);
}
@compute @workgroup_size(64) fn push(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  let own = stateIn[i];
  if (own.place.w < 0.0) { pushes[i] = vec4f(0.0); return; }
  let home = rest[i];
  var sum = rules.gravity;
  let ties = countOneBits(bonds[i] >> 1u);
  for (var k = 0u; k < 6u; k++) {
    if ((bonds[i] & (2u << k)) == 0u) { continue; }
    let j = links[8u * i + 2u + k];
    let other = stateIn[j];
    let hold = TIE / f32(max(ties, countOneBits(bonds[j] >> 1u))) / vec2f(rules.dt * rules.dt, rules.dt);
    let d = other.place.xyz - own.place.xyz;
    let l = max(length(d), 1e-6);
    let along = d / l;
    let speed = other.speed.xyz - own.speed.xyz;
    sum += along * (hold.x * (l - distance(home.xyz, rest[j].xyz)) + 0.8 * hold.y * dot(speed, along)) + 0.2 * hold.y * speed;
  }
  // Anything closer than the gap, unless it was made that close.
  var touching = 0.0;
  let cube = cubeOf(own.place.xyz);
  for (var c = 0; c < 27; c++) {
    let name = nameOf(cube + vec3i(c % 3, (c / 3) % 3, c / 9) - 1);
    var j = firsts[pcgHash(name) % CHAINS];
    for (var guard = 0u; j != NONE && guard < 256u; guard++) {
      let link = chains[j];
      if (link.y == name && j != i) {
        let other = stateIn[j];
        let d = own.place.xyz - other.place.xyz;
        let l = max(length(d), 1e-6);
        let overlap = min(rules.gap, distance(home.xyz, rest[j].xyz)) - l;
        if (overlap > 0.0) {
          sum += touch(overlap, d / l, own.speed.xyz - other.speed.xyz, TOUCH / max(4.0, max(own.spin.w, other.spin.w)));
          touching += 1.0;
        }
      }
      j = link.x;
    }
  }
  let sunk = rules.ground + home.w - own.place.y;
  if (sunk > 0.0) { sum += touch(sunk, vec3f(0.0, 1.0, 0.0), own.speed.xyz, GROUND); }
  pushes[i] = vec4f(sum, touching);
}

fn inverse(a: vec3f, b: vec3f, c: vec3f) -> mat3x3f {
  let r = cross(b, c);
  let s = cross(c, a);
  let t = cross(a, b);
  return transpose(mat3x3f(r, s, t)) * (1.0 / dot(a, r));
}
@compute @workgroup_size(64) fn advance(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= rules.count) { return; }
  var own = stateIn[i];
  // The unbroken piece this point belongs to. It stands for as long as any of it does.
  var low = i;
  while (low > links[8u * i] && (bonds[low - 1u] & 1u) == 1u) { low--; }
  var high = i;
  while (high < links[8u * i + 1u] && (bonds[high] & 1u) == 1u) { high++; }
  var stands = false;
  for (var j = low; j <= high; j++) { stands = stands || steps[j].x != NONE; }
  if (stands) { stateOut[i] = RodState(vec4f(own.place.xyz, -1.0), vec4f(0.0), own.turn, vec4f(0.0)); return; }

  let mass = f32(high - low + 1u);
  var middle = vec3f(0.0);
  var home = vec3f(0.0);
  var speed = vec3f(0.0);
  var force = vec3f(0.0);
  for (var j = low; j <= high; j++) {
    middle += stateIn[j].place.xyz / mass;
    home += rest[j].xyz / mass;
    speed += stateIn[j].speed.xyz / mass;
    force += forces[j].xyz;
  }
  // How hard it is to turn. Every point counts as a small ball, so even a straight rod resists a roll.
  let ball = 0.25 * rules.spacing * rules.spacing * mass;
  var a = vec3f(ball, 0.0, 0.0);
  var b = vec3f(0.0, ball, 0.0);
  var c = vec3f(0.0, 0.0, ball);
  var twist = vec3f(0.0);
  var reach = 0.0;
  for (var j = low; j <= high; j++) {
    let r = stateIn[j].place.xyz - middle;
    let rr = dot(r, r);
    a += vec3f(rr, 0.0, 0.0) - r * r.x;
    b += vec3f(0.0, rr, 0.0) - r * r.y;
    c += vec3f(0.0, 0.0, rr) - r * r.z;
    twist += cross(r, forces[j].xyz);
    reach = max(reach, sqrt(rr));
  }
  let pull = force / mass;
  let turning = inverse(a, b, c) * (twist - cross(own.spin.xyz, mat3x3f(a, b, c) * own.spin.xyz));

  // What each half does to the other at the joint after this point: all that bends it.
  if (i < high) {
    let joint = 0.5 * (own.place.xyz + stateIn[i + 1u].place.xyz);
    var bending = vec3f(0.0);
    for (var j = low; j <= i; j++) {
      let r = stateIn[j].place.xyz - middle;
      let gain = pull + cross(turning, r) + cross(own.spin.xyz, cross(own.spin.xyz, r));
      bending += cross(stateIn[j].place.xyz - joint, forces[j].xyz - gain);
    }
    strain[i] = max(strain[i], length(bending));
  }

  // A piece that is slow and nearly in balance lies still, until something tips it out of balance. A piece in the
  // air never is: all of gravity pulls at it, however weak that is.
  let weight = length(rules.gravity);
  let effort = length(pull) + length(turning) * reach;
  let pace = length(speed) + length(own.spin.xyz) * reach;
  let lies = own.speed.w > 0.5;
  if ((lies && effort < 0.6 * weight) || (pace < 0.05 && effort < 0.2 * weight)) { stateOut[i] = RodState(vec4f(own.place.xyz, 0.0), vec4f(0.0, 0.0, 0.0, 1.0), own.turn, vec4f(0.0, 0.0, 0.0, forces[i].w)); return; }

  let keep = exp(-rules.drag * rules.dt);
  speed = (speed + pull * rules.dt) * keep;
  speed *= min(1.0, 15.0 / max(length(speed), 1e-6));
  var spin = (own.spin.xyz + turning * rules.dt) * keep;
  spin *= min(1.0, 40.0 / max(length(spin), 1e-6));
  let half = 0.5 * rules.dt * spin;
  let q = own.turn;
  let turn = normalize(q + vec4f(half * q.w + cross(half, q.xyz), -dot(half, q.xyz)));
  let arm = rodTurn(turn, rest[i].xyz - home);
  stateOut[i] = RodState(vec4f(middle + speed * rules.dt + arm, 0.0), vec4f(speed + cross(spin, arm), 0.0), turn, vec4f(spin, forces[i].w));
}
