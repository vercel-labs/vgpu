// Chimney smoke: soft instanced puffs that rise, spread and drift on the breeze.
// No vertex buffers; each puff derives its path from its instance index.

import { sharpness } from "./focus.wgsl";

struct Camera {
  viewProjection: mat4x4f,
  position: vec3f,
  time: f32,
}

struct Smoke {
  right: vec3f,
  // 0 = day, 1 = night.
  night: f32,
  up: vec3f,
  // Mouth of the chimney, in world space.
  origin: vec3f,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> smoke: Smoke;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) corner: vec2f,
  // x: life 0..1, y: opacity, z: per-puff seed, w: sharpness for depth of field.
  @location(1) puff: vec4f,
}

struct FragmentOut {
  @location(0) color: vec4f,
  @location(1) focus: vec4f,
}

fn hash1(n: f32) -> f32 {
  return fract(sin(n * 12.9898) * 43758.5453);
}

fn hash2(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn valueNoise(p: vec2f) -> f32 {
  let cell = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(cell), hash2(cell + vec2f(1.0, 0.0)), u.x),
    mix(hash2(cell + vec2f(0.0, 1.0)), hash2(cell + vec2f(1.0, 1.0)), u.x),
    u.y,
  );
}

@vertex
fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
  );
  let id = f32(instance);
  let seed = vec4f(hash1(id + 0.71), hash1(id + 5.13), hash1(id + 11.9), hash1(id + 29.3));
  let life = fract(seed.x + camera.time * 0.085);

  // Straight up out of the chimney, then the breeze bends the plume and
  // turbulence widens it.
  var world = smoke.origin;
  world.z += 0.01 + life * (0.42 + seed.y * 0.2);
  world.x -= pow(life, 1.7) * (0.2 + seed.w * 0.1);
  world.x += sin(camera.time * 0.6 + seed.z * 20.0 + life * 5.0) * 0.03 * life;
  world.y += (seed.y - 0.5) * 0.09 * life;

  let size = (0.022 + life * 0.1) * (0.75 + seed.w * 0.5);
  let corner = corners[vertex];
  var out: VertexOut;
  out.clip = camera.viewProjection * vec4f(world + (smoke.right * corner.x + smoke.up * corner.y) * size, 1.0);
  out.corner = corner;
  let opacity = smoothstep(0.0, 0.07, life) * (1.0 - smoothstep(0.35, 1.0, life));
  out.puff = vec4f(life, opacity, seed.z, sharpness(world.y));
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> FragmentOut {
  let life = in.puff.x;
  // Wispy edges: noise erodes the soft disc, more as the puff ages.
  let wisp = valueNoise(in.corner * 2.2 + vec2f(in.puff.z * 37.0, camera.time * 0.12 + in.puff.z * 11.0));
  let disc = 1.0 - smoothstep(0.15, 1.0, length(in.corner) + (wisp - 0.5) * (0.35 + life * 0.4));
  let alpha = disc * in.puff.y * 0.5;

  // Lit from above; at night the base picks up the warm glow of the chimney.
  let shade = 0.78 + 0.22 * in.corner.y;
  let day = vec3f(1.5, 1.52, 1.58) * shade;
  let ember = vec3f(1.0, 0.5, 0.2) * 0.5 * pow(1.0 - life, 3.0);
  let night = vec3f(0.2, 0.21, 0.25) * shade + ember;
  let color = mix(day, night, smoke.night);

  var out: FragmentOut;
  out.color = vec4f(color * alpha, alpha);
  out.focus = vec4f(in.puff.w * alpha, 0.0, 0.0, alpha);
  return out;
}
