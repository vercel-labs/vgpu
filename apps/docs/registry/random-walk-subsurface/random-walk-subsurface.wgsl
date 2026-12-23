// Light that enters a solid, scatters inside it and leaves somewhere else, followed one path at a time
// (Chiang, Kutz and Burley, "Practical and Controllable Subsurface Scattering for Production Path
// Tracing", SIGGRAPH 2016 talk). Pure module: structs and functions only, no bindings, no entry points.
//
// The walk runs backwards, from the point the eye sees to the point where light entered. The surface
// itself is diffuse: a path starts in a cosine-distributed direction below it, and the light that
// arrives where the path comes out is gathered as on a matte surface.
//
//   distance: pick a channel c with probability w_c, w ∝ throughput * albedo, then t = -ln(1-u) / σ_c
//   scatter at t < d:   throughput *= albedo σ exp(-σ t) / Σ w_c σ_c exp(-σ_c t)
//   reach the surface d: throughput *= exp(-σ d) / Σ w_c exp(-σ_c d)
//   turn:     cos θ from the Henyey-Greenstein phase function with mean cosine g (isotropic for g = 0)
//
// The caller owns the geometry. Ask for the closest hit of `state.ray` and hand it back:
//
//   var walk = randomWalkSubsurfaceStart(point, outwardNormal, medium, seed);
//   while (!walk.done) {
//     let hit = trace(walk.ray);                       // closest hit up to walk.ray.tMax
//     walk = randomWalkSubsurfaceStep(walk, medium, hit.found, hit.t, dot(walk.ray.direction, hit.normal) > 0.0);
//   }
//   if (walk.escaped) { colour += walk.throughput * diffuseLightAt(the last hit); }
import { Ray, rayAt } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { pcgHash, pcgHashToUnit } from "../pcg-hash/pcg-hash.wgsl";

export struct SubsurfaceMedium {
  // How often light is scattered or absorbed, per unit of length and per colour channel.
  extinction: vec3f,
  // The mean cosine of a bounce, -0.95 to 0.95: above 0 light keeps going forward, below 0 it turns back.
  anisotropy: f32,
  // The share of those events that scatter, 0 to 1.
  albedo: vec3f,
}

// Function-local state, not a storage layout. Read `ray`, `done`, `escaped` and `throughput`.
export struct RandomWalkSubsurface {
  // The query to answer. `tMax` is the distance to the next scattering event.
  ray: Ray,
  throughput: vec3f,
  seed: u32,
  channel: vec3f,
  scatters: u32,
  done: bool,
  // True when the path came out through the surface; false when it was absorbed or got lost.
  escaped: bool,
}

const RANDOM_WALK_SUBSURFACE_LIMIT = 2048u;

// A counter-based stream: every draw hashes a fresh counter, so a seed fixes the whole path.
fn randomWalkDraw(state: ptr<function, u32>) -> f32 {
  *state = *state * 747796405u + 2891336453u;
  return pcgHashToUnit(pcgHash(*state));
}

// Cosine-distributed around `normal`, from two uniform numbers.
export fn randomWalkSubsurfaceCosine(normal: vec3f, u: vec2f) -> vec3f {
  let z = 1.0 - 2.0 * u.x;
  let phi = 6.283185307 * u.y;
  let ball = vec3f(sqrt(max(0.0, 1.0 - z * z)) * vec2f(cos(phi), sin(phi)), z);
  let d = normal + ball;
  let l = dot(d, d);
  return select(normal, d * inverseSqrt(l), l > 1e-10);
}

// A direction at an angle to `forward` drawn from the Henyey-Greenstein phase function.
export fn randomWalkSubsurfaceTurn(forward: vec3f, g: f32, u: vec2f) -> vec3f {
  var c = 1.0 - 2.0 * u.x;
  if (abs(g) > 1e-3) {
    let q = (1.0 - g * g) / (1.0 + g * c);
    c = clamp((1.0 + g * g - q * q) / (2.0 * g), -1.0, 1.0);
  }
  let s = sqrt(max(0.0, 1.0 - c * c));
  let phi = 6.283185307 * u.y;
  let side = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(forward.y) > 0.9);
  let t = normalize(cross(side, forward));
  return normalize(c * forward + s * (cos(phi) * t + sin(phi) * cross(forward, t)));
}

fn randomWalkFly(state: RandomWalkSubsurface, medium: SubsurfaceMedium, origin: vec3f, direction: vec3f, u: f32) -> RandomWalkSubsurface {
  var s = state;
  var rng = s.seed;
  let want = s.throughput * medium.albedo;
  let sum = want.r + want.g + want.b;
  s.channel = select(vec3f(1.0 / 3.0), want / sum, sum > 0.0);
  let pick = randomWalkDraw(&rng);
  let sigma = select(select(medium.extinction.b, medium.extinction.g, pick < s.channel.r + s.channel.g),
                     medium.extinction.r, pick < s.channel.r);
  s.seed = rng;
  s.ray = Ray(origin, 0.0, direction, -log(1.0 - u) / sigma);
  return s;
}

// `point` must lie just below the surface; `normal` points out of the solid. `entry` holds three
// uniform numbers for the first direction and distance, so a caller can stratify them.
export fn randomWalkSubsurfaceStart(point: vec3f, normal: vec3f, medium: SubsurfaceMedium, entry: vec3f, seed: u32) -> RandomWalkSubsurface {
  var s: RandomWalkSubsurface;
  s.throughput = vec3f(1.0);
  s.seed = seed;
  return randomWalkFly(s, medium, point, randomWalkSubsurfaceCosine(-normal, entry.xy), entry.z);
}

// `found` and `t`: the closest hit of state.ray up to its tMax. `leaving`: whether the ray crosses that
// surface from the inside. A path that meets a surface from the outside slipped through a crack and ends.
export fn randomWalkSubsurfaceStep(state: RandomWalkSubsurface, medium: SubsurfaceMedium, found: bool, t: f32, leaving: bool) -> RandomWalkSubsurface {
  if (state.done) { return state; }
  var s = state;
  if (found) {
    let fade = exp(-medium.extinction * t);
    s.throughput *= fade / dot(s.channel, fade);
    s.done = true;
    s.escaped = leaving;
    return s;
  }
  let flown = s.ray.tMax;
  // A start or a normal that is not a number would wander for ever: give up on it.
  if (!(flown < 1e30)) { s.done = true; return s; }
  let fade = exp(-medium.extinction * flown) * medium.extinction;
  s.throughput *= medium.albedo * fade / max(1e-30, dot(s.channel, fade));
  s.scatters++;
  var rng = s.seed;
  // Long paths carry little light: end them at random and strengthen the survivors to match.
  if (s.scatters >= 8u) {
    let keep = clamp(max(s.throughput.r, max(s.throughput.g, s.throughput.b)), 0.05, 1.0);
    if (randomWalkDraw(&rng) >= keep || s.scatters >= RANDOM_WALK_SUBSURFACE_LIMIT) {
      s.done = true;
      return s;
    }
    s.throughput /= keep;
  }
  let a = randomWalkDraw(&rng);
  let direction = randomWalkSubsurfaceTurn(state.ray.direction, medium.anisotropy, vec2f(a, randomWalkDraw(&rng)));
  let u = randomWalkDraw(&rng);
  s.seed = rng;
  return randomWalkFly(s, medium, rayAt(state.ray, flown), direction, u);
}
