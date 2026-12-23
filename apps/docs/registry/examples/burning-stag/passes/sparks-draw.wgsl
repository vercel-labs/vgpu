// Each spark as the streak it leaves while the shutter is open.
import { Camera, GLOW_REFERENCE, project, axialDepth } from "../burning-stag.wgsl";
import { blackbodyColor } from "../../../blackbody-color/blackbody-color.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
// Per spark: position and age, then velocity and life.
@group(0) @binding(1) var flight: texture_2d<f32>;
@group(0) @binding(2) var scene: texture_2d<f32>;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) at: vec2f,
  @location(1) @interpolate(flat, either) reach: f32,
  @location(2) @interpolate(flat, either) glow: vec3f,
  @location(3) @interpolate(flat, either) depth: f32,
}
@vertex fn vs_main(@builtin(vertex_index) index: u32, @builtin(instance_index) i: u32) -> Vertex {
  let place = textureLoad(flight, vec2u(i, 0u), 0);
  let motion = textureLoad(flight, vec2u(i, 1u), 0);
  let c = vec2f(f32(index == 1u || index == 3u || index == 4u), f32(index == 2u || index == 4u || index == 5u)) * 2.0 - 1.0;
  let trail = motion.xyz / 50.0;
  let middle = place.xyz - 0.5 * trail;
  let depth = axialDepth(camera, middle);
  let pixel = 2.0 * depth / (camera.focal * camera.size.y);
  let radius = max(0.0028, 0.75 * pixel);
  let view = normalize(middle - camera.eye);
  let across = normalize(cross(trail + vec3f(0.0, 1e-5, 0.0), view));
  let along = cross(view, across);
  let reach = 0.5 * abs(dot(trail, along));
  let world = middle + across * c.y * radius * 1.3 + along * c.x * (reach + radius * 1.3);
  let left = clamp(1.0 - place.w / max(motion.w, 1e-3), 0.0, 1.0);
  let alive = f32(place.w > 0.0 && place.w < motion.w && depth > camera.near);
  var out: Vertex;
  out.clip = project(camera, world) + vec4f(0.0, 0.0, 4.0 * depth + 4.0, 0.0) * (1.0 - alive);
  out.at = vec2f(c.x * (reach + radius * 1.3), c.y * radius * 1.3) / radius;
  out.reach = reach / radius;
  out.depth = depth;
  out.glow = alive * blackbodyColor(mix(980.0, 1420.0, sqrt(left)), GLOW_REFERENCE) * 9.0 * min(1.0, 0.0028 / radius) * smoothstep(0.0, 0.2, left);
  return out;
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  if (textureLoad(scene, vec2i(in.clip.xy), 0).a < in.depth) { discard; }
  let d = length(vec2f(max(abs(in.at.x) - in.reach, 0.0), in.at.y));
  return vec4f(in.glow * (1.0 - smoothstep(0.72, 1.12, d)), 0.0);
}
