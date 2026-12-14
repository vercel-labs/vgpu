// Snow backdrop, for the light theme. Stands in for the hero's wall with the same snow the winter
// scene is made of: soft drifts, a flocked grain, and glitter that flashes as
// the camera moves. Drawn on the wall's plane, so the prism's shadow and the
// glass sit on it exactly as they do on the plaster.

import { srgbToLinear3 } from "@vgpu/wgsl-std/color";

struct SnowWall {
  viewProjection: mat4x4f,
  cameraPosition: vec3f,
  wallHalfExtent: vec2f,
  time: f32,
}

@group(0) @binding(0) var<uniform> snow: SnowWall;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec2f,
  @location(1) uv: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> VertexOut {
  let corners = array<vec2f, 6>(
    vec2f(0.0, 1.0), vec2f(1.0, 1.0), vec2f(1.0, 0.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(0.0, 0.0),
  );
  let uv = corners[index];
  let world = (uv - vec2f(0.5)) * vec2f(2.0, -2.0) * snow.wallHalfExtent;
  var out: VertexOut;
  out.position = snow.viewProjection * vec4f(world, 0.0, 1.0);
  out.world = world;
  out.uv = uv;
  return out;
}

fn hash2(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn smoothNoise(p: vec2f) -> f32 {
  let cell = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash2(cell), hash2(cell + vec2f(1.0, 0.0)), u.x),
    mix(hash2(cell + vec2f(0.0, 1.0)), hash2(cell + vec2f(1.0, 1.0)), u.x),
    u.y,
  );
}

// Height of the snow: broad drifts with a little wind ripple on top.
fn drift(p: vec2f) -> f32 {
  let broad = smoothNoise(p * 1.3 + 11.0) + smoothNoise(p * 2.9 + 3.0) * 0.35;
  // Wind ripple, running across the light so it catches it.
  let ripple = smoothNoise(vec2f((p.x + p.y) * 9.0, (p.x - p.y) * 3.0) + 40.0) * 0.035;
  return broad + ripple;
}

// The presentation pass tone maps with ACES; this is the light that ACES turns
// back into the color asked for.
fn beforeAces(display: vec3f) -> vec3f {
  let y = clamp(display, vec3f(0.0), vec3f(0.995));
  let a = 2.43 * y - 2.51;
  let b = 0.59 * y - 0.03;
  let c = 0.14 * y;
  return (-b - sqrt(max(b * b - 4.0 * a * c, vec3f(0.0)))) / (2.0 * a);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let p = in.world;
  let reach = 0.012;
  let height = drift(p);
  let slope = vec2f(drift(p + vec2f(reach, 0.0)) - height, drift(p + vec2f(0.0, reach)) - height) / reach;
  let normal = normalize(vec3f(-slope * 0.11, 1.0));
  // Low light from the upper left, as on the hero's wall.
  let source = normalize(vec3f(-0.62, 0.5, 0.42));
  let lit = clamp(dot(normal, source) / source.z, 0.0, 2.0);
  let shade = smoothstep(0.25, 1.2, lit);

  // White snow whose hollows fill with sky blue.
  var color = mix(vec3f(0.875, 0.905, 0.955), vec3f(0.985, 0.985, 0.98), shade);

  // Flocked grain, like the snow inside the glass.
  color *= 0.965 + 0.07 * hash2(floor(p * 900.0));

  // Glitter: flecks with their own facing, so they flash as the camera moves.
  let cell = floor(p * 520.0);
  let fleck = normalize(vec3f(hash2(cell), hash2(cell + 17.0), hash2(cell + 43.0)) * 2.0 - 1.0 + normal * 1.1);
  let view = normalize(snow.cameraPosition - vec3f(p, 0.0));
  let twinkle = 0.6 + 0.4 * sin(snow.time * (0.6 + hash2(cell + 5.0) * 1.8) + hash2(cell + 29.0) * 40.0);
  let flash = pow(max(dot(fleck, normalize(view + source)), 0.0), 90.0) * step(0.86, hash2(cell + 91.0)) * twinkle;
  color += flash * shade * vec3f(0.5, 0.48, 0.42);

  // The edges fall away so the type and the prism hold the middle.
  let edge = smoothstep(0.35, 1.05, length((in.uv - vec2f(0.5)) * vec2f(1.0, 1.25)));
  color *= 1.0 - edge * 0.05;

  return vec4f(beforeAces(srgbToLinear3(clamp(color, vec3f(0.0), vec3f(1.0)))), 1.0);
}
