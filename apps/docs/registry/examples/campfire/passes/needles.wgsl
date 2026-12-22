// Pine needles and twigs on the floor: one bent strip per instance, scattered by hash.
import { Camera, MOON, MOON_DIRECTION, SKY_LIGHT, project, axialDepth, shadeUv, groundHeight } from "../campfire.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { pcgHash4d } from "../../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var shade: texture_2d<f32>;
@group(0) @binding(3) var around: sampler;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) along: vec3f,
  @location(2) tint: vec3f,
  @location(3) across: f32,
}
@vertex fn vs_main(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let a = vec4f(pcgHash4d(vec4u(instance, 7u, 1u, 0u)) >> vec4u(8u)) / 16777216.0;
  let b = vec4f(pcgHash4d(vec4u(instance, 9u, 2u, 0u)) >> vec4u(8u)) / 16777216.0;
  // Denser near the fire's edge, and never inside the ring.
  let r = 0.50 + 4.6 * pow(a.x, 1.55);
  let w = a.y * 6.2831853;
  let middle = r * vec2f(cos(w), sin(w));
  let twig = f32(instance % 34u == 0u);
  let length_ = mix(mix(0.035, 0.085, a.z), mix(0.07, 0.24, a.z * a.z), twig);
  let turn = a.w * 6.2831853;
  let d = vec2f(cos(turn), sin(turn));
  let seg = index / 6u;
  let c = index % 6u;
  let end = f32(seg) + f32(c == 1u || c == 3u || c == 4u);
  let sideways = select(-1.0, 1.0, c == 2u || c == 4u || c == 5u);
  let t = end / 2.0 - 0.5;
  let bend = (b.x - 0.5) * 0.35 * length_ * (1.0 - 4.0 * t * t);
  let p = middle + d * t * length_ + vec2f(-d.y, d.x) * bend;
  let tilt = (b.y - 0.35) * 0.42 * (1.0 - twig);
  let lift = 0.004 + 0.010 * b.z + (t + 0.5) * max(tilt, 0.0) * length_ + (0.5 - t) * max(-tilt, 0.0) * length_;
  var world = vec3f(p.x, groundHeight(p) + lift, p.y);
  let along = normalize(vec3f(d.x, tilt, d.y));
  let view = normalize(world - camera.eye);
  let width = mix(0.00085, mix(0.002, 0.0048, b.w), twig) * (1.0 - 0.5 * f32(end > 1.5));
  // Never thinner than a pixel, or it would sparkle.
  let pixel = 0.55 * dot(world - camera.eye, camera.forward) * 2.0 / (camera.focal * camera.size.y);
  world += normalize(cross(along, view)) * sideways * max(width, pixel);
  let dry = mix(vec3f(0.17, 0.078, 0.028), vec3f(0.35, 0.185, 0.072), b.z);
  let tint = mix(mix(dry, vec3f(0.10, 0.105, 0.035), f32(b.w > 0.93)), vec3f(0.105, 0.072, 0.05), twig) * min(1.0, 0.45 + width / pixel);
  return Vertex(project(camera, world), world, along, tint, sideways);
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let v = normalize(camera.eye - in.world);
  let along = normalize(in.along);
  let side = normalize(cross(along, v));
  let n = normalize(cross(side, along) + side * in.across * 0.8);
  var c = vec3f(0.0);
  let seen = textureSampleLevel(shade, around, shadeUv(in.world.xz), 0.0).r;
  let e = volumeLampIrradiance(lamp, in.world, n) * seen;
  // A thin waxy cylinder: bright where the light and the eye mirror each other about its axis.
  let l = normalize(lamp.position - in.world);
  let h = dot(along, normalize(l + v));
  c += e * (in.tint / 3.14159265 + 0.10 * pow(max(1.0 - h * h, 0.0), 60.0));
  c += in.tint * (SKY_LIGHT + MOON / 3.14159265 * max(dot(n, MOON_DIRECTION), 0.0) * 0.7);
  return vec4f(c, axialDepth(camera, in.world));
}
