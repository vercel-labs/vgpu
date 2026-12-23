// At the light's own resolution, two rays a texel: one to a torch, and one that neighbours take turns
// with, to the key light or for a bounce. The output is the light that arrives at a surface. Its colour
// comes later, so the blur never smears texture.
import {
  Body, Frame, GROUND, KEY, KEY_RADIUS, Lamp, MISTY, PI, TO_KEY,
  albedo, basis, cosineDirection, dither, lightPixel, limit, luminance, random, sane, seed, sky, viewRay,
} from "../shared.wgsl";
import { RefitBvhNode } from "../../../refit-bvh/refit-bvh.wgsl";
import { closest, normalAt, occluded } from "../rays.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> nodes: array<RefitBvhNode>;
@group(0) @binding(3) var<storage, read> order: array<u32>;
@group(0) @binding(4) var<storage, read> lamps: array<Lamp>;
@group(1) @binding(0) var normalMap: texture_2d<f32>;
@group(1) @binding(1) var depthMap: texture_2d<f32>;
@group(1) @binding(2) var motionMap: texture_2d<f32>;
@group(1) @binding(3) var lastGuide: texture_2d<f32>;
@group(1) @binding(4) var lastLight: texture_2d<f32>;
@group(1) @binding(5) var lightVolume: texture_3d<f32>;
@group(1) @binding(6) var linear: sampler;

struct Output {
  @location(0) soft: vec4f,   // the light of the key, the sky and other surfaces, and the share of torch light that arrives
  @location(1) guide: vec4f,  // normal, view depth
  @location(2) fire: vec4f,   // x: the torch light that would arrive without shadows
}

/** The luminance a torch gives a surface when nothing is in between. */
fn strength(lamp: Lamp, p: vec3f, n: vec3f) -> f32 {
  let d = lamp.at - p;
  let d2 = max(dot(d, d), lamp.size * lamp.size);
  let facing = clamp((dot(n, d) + lamp.size * 0.4) / (sqrt(d2) + lamp.size * 0.4), 0.0, 1.0);
  return lamp.power / d2 * facing;
}

// air.wgsl keeps a map of the light in the air, shadows included. It holds a quarter of what lamps
// throw, from every side, and a surface sees half of the sides.
fn airlight(p: vec3f, n: vec3f, away: f32) -> vec3f {
  let span = vec3f(textureDimensions(lightVolume)) * frame.cell;
  return textureSampleLevel(lightVolume, linear, (p + n * away * frame.cell) / span + vec3f(0.5, 0.0, 0.5), 0.0).rgb;
}
// Together these make the low quality as bright as the high one.
const AIR = 0.08;
const OPEN = 0.42; // sky that finds its way in between the walls

/** The light that comes from where one ray ends. A surface there is lit as it was in the last frame, so light keeps bouncing. */
fn bounce(origin: vec3f, ray: vec3f) -> vec3f {
  let hit = closest(&nodes, &order, &bodies, origin, ray, 20.0);
  let down = select(1e30, -origin.y / ray.y, ray.y < 0.0);
  if (hit.body == 0u && down > hit.t) { return sky(ray); }
  let at = origin + ray * min(hit.t, down);
  var normal = vec3f(0.0, 1.0, 0.0);
  var color = albedo(GROUND, 0.0);
  if (hit.t < down) {
    normal = normalAt(bodies[hit.body], at);
    color = albedo(bodies[hit.body].material, bodies[hit.body].tint);
  }
  let clip = frame.prevViewProj * vec4f(at, 1.0);
  let seen = clip.xy / max(clip.w, 0.1) * vec2f(0.5, -0.5) + 0.5;
  if (frame.fresh == 0u && clip.w > 0.1 && all(seen > vec2f(0.0)) && all(seen < vec2f(1.0))) {
    let c = vec2i(seen * frame.half);
    let guide = textureLoad(lastGuide, c, 0);
    if (abs(guide.w - clip.w) < 0.03 * clip.w + 0.05 && dot(guide.xyz, normal) > 0.5) { return color * textureLoad(lastLight, c, 0).rgb; }
  }
  return color * 1.8 * airlight(at, normal, 0.4); // off screen
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> Output {
  let texel = vec2u(position.xy);
  let pixel = lightPixel(frame, vec2i(texel));
  let depth = textureLoad(depthMap, pixel, 0).x;
  if (depth <= 0.0) { return Output(vec4f(0.0), vec4f(0.0), vec4f(0.0)); }
  let uv = (vec2f(pixel) + 0.5) / frame.size - frame.jitter * vec2f(0.5, -0.5);
  let z = frame.eye.w / depth;
  let p = frame.eye.xyz + viewRay(frame, uv) * z;
  let n = textureLoad(normalMap, pixel, 0).xyz;
  if (p.y < 0.02 && dot(p.xz, p.xz) > MISTY) { return Output(vec4f(0.0), vec4f(0.0), vec4f(0.0)); }
  var rng = seed(texel, frame.index);
  let origin = p + n * (0.022 + z * 0.0004);

  // Fire. How bright each torch would be here without shadows is known, so add them all up. Only what
  // is in the way has to be found out: pick one torch by its share of the sum, and see whether a ray
  // gets there. On average that is the share of the light that arrives, and the blur only has to smooth
  // that share. The pools of light around the torches stay as sharp as they are.
  var arrives = 1.0;
  var sum = 0.0;
  var sums: array<f32, 16>; // after every eighth torch, so that finding the one picked takes few steps
  for (var i = 0u; i < frame.torches.y; i++) {
    sum += strength(lamps[i], p, n);
    if (i % 8u == 7u) { sums[i / 8u] = sum; }
  }
  if (sum > 0.0) {
    let pick = dither(position.xy, frame.index) * sum; // neighbours pick different ones
    var i = 0u;
    var passed = 0.0;
    while (i + 8u < frame.torches.y && sums[i / 8u] <= pick) {
      passed = sums[i / 8u];
      i += 8u;
    }
    for (; i + 1u < frame.torches.y; i++) {
      passed += strength(lamps[i], p, n);
      if (passed > pick) { break; }
    }
    let lamp = lamps[i];
    let r = vec3f(random(&rng), random(&rng), random(&rng)) * 2.0 - 1.0;
    let d = lamp.at + r * lamp.size * 0.62 - origin;
    let far = length(d);
    if (dot(d, n) > 0.0 && occluded(&nodes, &order, &bodies, origin, d / far, far - lamp.size * 0.5, frame.torches.x + i)) { arrives = 0.0; }
  }

  // Everything else is soft: the key light, and what the sky and other surfaces send. The two halves of
  // a checkerboard take turns, so each counts double.
  var soft = vec3f(0.0);
  let bounces = ((texel.x + texel.y + frame.index) & 1u) == 0u;
  if (frame.low == 1u) {
    // No bounce here. Cells of air inside a wall hold light from both sides of it, so read that map
    // well clear of the wall, and in two places, which hides the cells.
    let air = airlight(p, n, 1.3) + airlight(p, normalize(n + vec3f(0.0, 0.6, 0.0)), 2.2);
    soft += AIR * min(air, vec3f(0.55, 0.30, 0.24)) + OPEN * sky(n);
  }
  if (!bounces) {
    let spread = vec2f(sqrt(random(&rng)) * KEY_RADIUS, random(&rng) * 2.0 * PI);
    let toKey = normalize(TO_KEY + basis(TO_KEY) * vec3f(spread.x * cos(spread.y), spread.x * sin(spread.y), 0.0));
    let facing = dot(n, toKey);
    if (facing > 0.0 && !occluded(&nodes, &order, &bodies, origin, toKey, 90.0, 0u)) { soft += 2.0 * KEY * facing; }
  } else if (frame.low == 0u) {
    soft += 2.0 * bounce(origin, cosineDirection(n, vec2f(random(&rng), random(&rng))));
  }
  return Output(vec4f(sane(limit(soft, 3.0)), arrives), vec4f(n, z), vec4f(sum, 0.0, 0.0, 0.0));
}
