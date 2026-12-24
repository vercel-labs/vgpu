// Torch flames: one quad each, showing the film fire.wgsl baked. A flame stands upright whatever its
// torch does, and leans away from where the torch is going.
import { ABOVE, BELOW, Body, Frame, Pose, TALL, WIDE, flameRoot, sane } from "../shared.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> previous: array<Pose>;
@group(1) @binding(0) var depthMap: texture_2d<f32>;
@group(1) @binding(1) var dustMap: texture_2d<f32>;
@group(1) @binding(2) var fire: texture_3d<f32>;
@group(1) @binding(3) var linear: sampler;
@group(1) @binding(4) var looped: sampler;

struct Fire {
  @builtin(position) clip: vec4f,
  @location(0) spot: vec2f,                      // where in the film
  @location(1) depth: f32,
  @location(2) @interpolate(flat, either) show: vec4f,   // moment in the film, strength, 1 when it flies past, size of a pixel in the film
}

@vertex fn flameVertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) instance: u32) -> Fire {
  let i = frame.torches.x + instance;
  let b = bodies[i];
  let strength = b.heat;
  var out: Fire;
  if (strength < 0.02) { return out; }
  let root = flameRoot(b.at, b.turn, b.half);
  let v = (root - flameRoot(previous[i].at.xyz, previous[i].turn, b.half)) / max(frame.dt, 1e-3);
  let drag = -v * 0.055;
  let lean = vec3f(0.0, 1.0, 0.0) + drag * min(1.0, 1.1 / max(length(drag), 1e-4));
  let tall = TALL * (0.55 + 0.45 * min(strength, 1.1)) * clamp(length(lean), 0.7, 1.5);
  let axis = normalize(lean + vec3f(0.0, 1e-3, 0.0));
  // The quad faces the eye. Seen from above a flame gets shorter, but never flat: it is as deep as it is wide.
  let toEye = normalize(frame.eye.xyz - root);
  let along = dot(axis, toEye);
  let side = normalize(cross(axis, toEye) + vec3f(1e-5));
  let up = normalize(axis - toEye * along + vec3f(0.0, 1e-4, 0.0));
  let height = tall * sqrt(max(1.0 - along * along, 0.0)) + WIDE * abs(along);
  let at = array<vec2f, 6>(vec2f(-1, 0), vec2f(1, 0), vec2f(1, 1), vec2f(-1, 0), vec2f(1, 1), vec2f(-1, 1))[corner];
  let own = fract(vec3f(f32(i)) * vec3f(0.7548, 0.5698, 0.3247)); // each torch starts elsewhere in the film, and half of them mirror it
  let world = root + side * at.x * WIDE + up * mix(-BELOW, ABOVE, at.y) * height;
  let clip = frame.viewProj * vec4f(world, 1.0);
  out.clip = clip + vec4f(frame.jitter * clip.w, 0.0, 0.0);
  out.spot = vec2f(0.5 + 0.5 * at.x * select(-1.0, 1.0, own.y > 0.5), 1.0 - at.y);
  out.depth = clip.w;
  out.show = vec4f(own.x + frame.time * mix(0.36, 0.42, own.z), strength, step(4.0, length(v)), clip.w / (frame.focal * 2.0 * WIDE));
  return out;
}

@fragment fn flameFragment(in: Fire) -> @location(0) vec4f {
  // From afar a pixel covers many texels: four taps keep it from sparkling.
  let o = 0.25 * in.show.w * vec2f(1.0, 2.0 * WIDE / (TALL * (BELOW + ABOVE)));
  var c = vec4f(0.0);
  for (var k = 0; k < 4; k++) { c += 0.25 * textureSampleLevel(fire, looped, vec3f(in.spot + o * vec2f(f32(k & 1) * 2.0 - 1.0, f32(k >> 1u) * 2.0 - 1.0), in.show.x), 0.0); }
  let depth = textureLoad(depthMap, vec2i(in.clip.xy), 0).x;
  let wall = select(1e6, frame.eye.w / depth, depth > 0.0);
  let open = smoothstep(-0.06, 0.06, wall - in.depth);
  let air = textureSampleLevel(dustMap, linear, in.clip.xy / frame.size, 0.0).a;
  let seen = c.a * open;
  return vec4f(sane(c.rgb * min(in.show.y, 1.2) * open * air), seen + 8.0 * in.show.z * step(0.01, seen)); // settle.wgsl reads this
}
