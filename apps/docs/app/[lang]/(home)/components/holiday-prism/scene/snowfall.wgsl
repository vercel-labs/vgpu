// Snowfall: instanced billboards with no vertex buffers. Every flake derives its
// path from its instance index, so there is no per-frame CPU work.

import { sharpness } from "./focus.wgsl";

struct Camera {
  viewProjection: mat4x4f,
  position: vec3f,
  time: f32,
}

struct Snowfall {
  right: vec3f,
  // 0 = day, 1 = night.
  night: f32,
  up: vec3f,
  // Flakes that fall all the time. The ones after them only show while stirred.
  calmFlakes: f32,
  // halfWidth, height, halfDepth and floor of the volume the snow falls through.
  bounds: vec4f,
  // A shaken globe. x: how far the swirl has turned. y: how stirred up the snow
  // is, 0 to 1. zw: the snow lagging behind the glass, in world X and Z.
  stir: vec4f,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> snowfall: Snowfall;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) corner: vec2f,
  @location(1) alpha: f32,
  @location(2) sharp: f32,
}

struct FragmentOut {
  @location(0) color: vec4f,
  @location(1) focus: vec4f,
}

fn hash1(n: f32) -> f32 {
  return fract(sin(n * 12.9898) * 43758.5453);
}

@vertex
fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
  );
  let id = f32(instance);
  let seed = vec4f(hash1(id + 0.13), hash1(id + 7.31), hash1(id + 19.7), hash1(id + 43.9));
  let halfWidth = snowfall.bounds.x;
  let height = snowfall.bounds.y;
  let halfDepth = snowfall.bounds.z;
  let floorLevel = snowfall.bounds.w;

  let speed = 0.035 + seed.w * 0.04;
  let fall = fract(seed.z + camera.time * speed);
  let span = height - floorLevel;
  var world = vec3f(
    (seed.x * 2.0 - 1.0) * halfWidth,
    (seed.y * 2.0 - 1.0) * halfDepth + 0.2,
    height - fall * span,
  );
  // A slight breeze, plus each flake's own flutter.
  world.x += sin(camera.time * 0.6 + id) * 0.02 + sin(camera.time * 0.21) * 0.03;

  // Shaken: every flake loops away from its path at its own pace, and returns
  // to it as the stir dies down, so settling has no jump.
  let energy = snowfall.stir.y;
  let turnA = snowfall.stir.x * (0.6 + seed.x * 0.9) + seed.y * 6.2832;
  let turnB = snowfall.stir.x * (0.5 + seed.z * 0.8) + seed.w * 6.2832;
  let orbit = vec3f(
    sin(turnA) + 0.5 * sin(turnB * 1.7),
    cos(turnB),
    sin(turnA * 1.3 + 1.0) * cos(turnB * 0.7),
  );
  // Eased, so a light stir only nudges the snow and it settles gently.
  let drift = energy * energy * (3.0 - 2.0 * energy);
  world += orbit * vec3f(halfWidth * 0.16, halfDepth * 0.14, span * 0.14) * drift * (0.4 + 0.6 * seed.w);
  world += vec3f(snowfall.stir.z, 0.0, snowfall.stir.w) * (0.5 + 0.5 * seed.y);
  // The extra flakes join in one by one as the stir builds.
  let extra = step(snowfall.calmFlakes, id);
  let joined = mix(1.0, smoothstep(seed.x * 0.5, seed.x * 0.5 + 0.3, energy), extra);

  let size = 0.0045 + seed.w * 0.006;
  let corner = corners[vertex];
  let billboard = world + (snowfall.right * corner.x + snowfall.up * corner.y) * size;

  var out: VertexOut;
  out.clip = camera.viewProjection * vec4f(billboard, 1.0);
  out.corner = corner;
  out.sharp = sharpness(world.y);
  out.alpha = smoothstep(0.0, 0.06, fall) * (1.0 - smoothstep(0.92, 1.0, fall)) * joined;
  if (joined <= 0.0) {
    // Not in the air yet: outside the clip volume, so it costs no pixels.
    out.clip = vec4f(0.0, 0.0, 2.0, 1.0);
  }
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> FragmentOut {
  let falloff = 1.0 - smoothstep(0.35, 1.0, length(in.corner));
  let brightness = mix(1.6, 0.75, snowfall.night);
  let alpha = falloff * in.alpha * 0.9;
  var out: FragmentOut;
  out.color = vec4f(vec3f(brightness) * alpha, alpha);
  out.focus = vec4f(in.sharp * alpha, 0.0, 0.0, alpha);
  return out;
}
