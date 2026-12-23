// Structs, colours and small functions that several passes share.
import { pcgHash, pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";

export struct Frame {
  viewProj: mat4x4f,
  prevViewProj: mat4x4f,
  eye: vec4f,        // w: near plane
  right: vec4f,      // times tan(half the field of view across)
  up: vec4f,         // times tan(half the field of view down)
  forward: vec4f,
  moved: f32,        // how far the camera went and turned since the last frame
  focal: f32,        // pixels per unit of tan(angle)
  size: vec2f,
  jitter: vec2f,     // in clip units
  half: vec2f,       // size of the light buffers, half the picture's at most
  alpha: f32,        // between the two physics snapshots
  time: f32,
  dt: f32,
  airDt: f32,        // time since the dust last moved: at low quality it moves every other frame
  index: u32,
  count: u32,
  torches: vec2u,    // the first one, and how many
  fresh: u32,        // 1 when there is no past to use
  low: u32,          // 1 for low quality
  warmth: f32,       // 0 to 1 as the torches are lit one after another
  cell: f32,         // size of one cell of air, metres
}
export struct Pose { at: vec4f, turn: vec4f }
export struct Body {
  at: vec3f,
  heat: f32,         // how strongly a torch burns
  turn: vec4f,
  half: vec3f,
  round: f32,        // the radius of a ball, or minus the lean of a stone's +z face
  material: f32,
  tint: f32,         // the whole part is moss, 0 to 7
  bevel: f32,
  bright: f32,       // how much more light a torch gives than most
}
/** A torch as a lamp, so that a pass that weighs them all reads little. `power` is the luminance of `light`. */
export struct Lamp { at: vec3f, size: f32, light: vec3f, power: f32 }

export const GROUND = 0.0;
export const BALL = 1.0;
export const TORCH = 2.0;
export const STONE = 3.0;
export const SLAB = 4.0;
export const GRASS = 5.0;
export const TIMBER = 6.0;
export const PINE = 7.0;
export const PI = 3.14159265;
/** Beyond this far from the middle, squared, mist hides the ground completely. */
export const MISTY = 1850.0;

export fn rotate(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
export fn unrotate(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) - q.w * v); }
export fn luminance(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

/** A sequence of numbers from 0 to 1 for one pixel or cell in one frame. */
export fn seed(cell: vec2u, frame: u32) -> u32 { return pcgHash3d(vec3u(cell, frame)).x; }
export fn random(state: ptr<function, u32>) -> f32 {
  *state = pcgHash(*state);
  return pcgHashToUnit(*state);
}

export fn basis(n: vec3f) -> mat3x3f {
  let s = select(1.0, -1.0, n.z < 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
export fn cosineDirection(n: vec3f, u: vec2f) -> vec3f {
  let r = sqrt(u.x);
  let phi = 2.0 * PI * u.y;
  return basis(n) * vec3f(r * cos(phi), r * sin(phi), sqrt(max(0.0, 1.0 - u.x)));
}

// The light the sky gives after sunset: blue overhead, a dusty rose band low in the west.
export fn sky(d: vec3f) -> vec3f {
  let h = max(d.y, 0.0);
  let toward = 0.5 + 0.5 * dot(normalize(vec3f(d.x, 0.0, d.z) + vec3f(1e-5)), normalize(vec3f(-0.75, 0.0, -0.66)));
  let west = toward * toward;
  let band = mix(vec3f(0.0230, 0.0310, 0.0600), vec3f(0.1300, 0.0560, 0.0560), west);
  let c = mix(vec3f(0.0135, 0.0250, 0.0600), vec3f(0.0060, 0.0125, 0.0360), smoothstep(0.08, 0.75, h));
  return mix(band, c, smoothstep(-0.02, 0.19, h));
}
/** The key light: a cool glow from the west, with a soft edge. */
export const KEY = vec3f(0.105, 0.140, 0.245);
export const TO_KEY = vec3f(-0.85354, 0.49624, 0.15880);
export const KEY_RADIUS = 0.10;

/** Pitch that glows: red, orange, amber, then nearly white. */
export fn glow(heat: f32) -> vec3f {
  let h = clamp(heat, 0.0, 1.4);
  let hue = mix(mix(vec3f(1.0, 0.040, 0.005), vec3f(1.0, 0.165, 0.016), smoothstep(0.25, 0.75, h)), vec3f(1.0, 0.36, 0.075), smoothstep(0.75, 1.35, h));
  return hue * (h * h * h * h) * 3.0;
}

// The slice of air a flame fills, in metres: fire.wgsl bakes it and flame.wgsl draws it.
export const TALL = 1.05;
export const WIDE = 0.36;
export const BELOW = 0.10; // the part of its height that starts under the root
export const ABOVE = 1.06;
/** A flame stands above the head of its torch, and up is always up, however the torch lies. */
export fn flameRoot(at: vec3f, turn: vec4f, half: vec3f) -> vec3f { return at + rotate(turn, vec3f(0.0, half.y * 0.86, 0.0)); }
export fn lampOf(b: Body) -> Lamp {
  let light = vec3f(2.1, 0.5985, 0.1008) * b.heat * b.bright;
  return Lamp(flameRoot(b.at, b.turn, b.half) + vec3f(0.0, 0.36, 0.0), 0.46, light, luminance(light));
}

/**
 * Black instead of an infinite or undefined colour, which would spread through the bloom, the light
 * meter and every later frame. It looks at the bits, as a compiler may assume there are none.
 */
export fn sane(c: vec3f) -> vec3f {
  let broken = (bitcast<vec3u>(c) & vec3u(0x7f800000u)) == vec3u(0x7f800000u);
  return select(c, vec3f(0.0), any(broken));
}
/** Limit brightness without bending the hue. */
export fn limit(c: vec3f, top: f32) -> vec3f { return c * min(1.0, top / max(max(c.r, max(c.g, c.b)), 1e-6)); }

fn hash(p: vec3f) -> f32 {
  var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** Value noise, 0 to 1. */
export fn noise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3f(1, 0, 0)), u.x), mix(hash(i + vec3f(0, 1, 0)), hash(i + vec3f(1, 1, 0)), u.x), u.y),
    mix(mix(hash(i + vec3f(0, 0, 1)), hash(i + vec3f(1, 0, 1)), u.x), mix(hash(i + vec3f(0, 1, 1)), hash(i + vec3f(1, 1, 1)), u.x), u.y),
    u.z);
}

/** The colour of a body before weather and wear. Rays that hit one use this alone. */
export fn albedo(material: f32, tinted: f32) -> vec3f {
  let tint = fract(tinted);
  if (material == STONE) {
    // Weathered field stone: mostly violet grey, some of it warm, a little of it nearly black.
    let kind = fract(tint * 7.13);
    let grey = mix(vec3f(0.170, 0.166, 0.192), vec3f(0.385, 0.368, 0.378), fract(tint * 3.71));
    let other = select(vec3f(0.365, 0.312, 0.262), vec3f(0.108, 0.106, 0.130), kind > 0.86);
    return mix(grey, other, select(0.0, 0.85, kind > 0.70));
  }
  if (material == GRASS || material == GROUND) { return vec3f(0.100, 0.120, 0.038); }
  if (material == SLAB) { return mix(vec3f(0.205, 0.198, 0.210), vec3f(0.285, 0.272, 0.275), tint); }
  if (material == TIMBER) { return mix(vec3f(0.115, 0.068, 0.040), vec3f(0.190, 0.120, 0.072), tint); }
  if (material == PINE) { return mix(vec3f(0.070, 0.100, 0.042), vec3f(0.170, 0.150, 0.044), tint * tint); }
  if (material == TORCH) { return vec3f(0.105, 0.066, 0.042); }
  return vec3f(0.04);
}

/** The full-resolution pixel that one texel of the light buffers looks at. */
export fn lightPixel(f: Frame, texel: vec2i) -> vec2i { return clamp(vec2i((vec2f(texel) + 0.5) * f.size / f.half), vec2i(0), vec2i(f.size) - 1); }
/** A ray through a point of the picture, one metre deep. */
export fn viewRay(f: Frame, uv: vec2f) -> vec3f { return f.forward.xyz + (uv.x * 2.0 - 1.0) * f.right.xyz + (1.0 - uv.y * 2.0) * f.up.xyz; }
/** Dither that changes every frame, in a pattern the eye does not see. */
export fn dither(position: vec2f, index: u32) -> f32 { return fract(52.9829189 * fract(dot(position + f32(index % 64u) * 5.588238, vec2f(0.06711056, 0.00583715)))); }
