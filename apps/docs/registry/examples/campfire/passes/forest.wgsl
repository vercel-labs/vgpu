// Pines around the clearing. One instance per tree: a tapered trunk, then boughs hung in whorls.
import { Camera, MOON, MOON_DIRECTION, SKY_LIGHT, project, axialDepth, haze, groundHeight } from "../campfire.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { pcgHash4d } from "../../../pcg-hash/pcg-hash.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;
const TRUNK = 6u * 7u * 8u;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat, either) kind: f32,
}
fn random(a: u32, b: u32) -> vec4f { return vec4f(pcgHash4d(vec4u(a, b, 5u, 0u)) >> vec4u(8u)) / 16777216.0; }
fn corner(i: u32) -> vec2f {
  return vec2f(f32(i == 1u || i == 3u || i == 4u), f32(i == 2u || i == 4u || i == 5u));
}
@vertex fn vs_main(@builtin(vertex_index) index: u32, @builtin(instance_index) tree: u32) -> Vertex {
  let a = random(tree, 1u);
  let b = random(tree, 2u);
  // Behind the fire and to the sides, nearest first; the camera's side stays clear.
  let w = mix(-3.35, 0.21, fract(f32(tree) * 0.61803399 + 0.04 * a.x));
  let r = 5.6 + 24.0 * pow((f32(tree) + a.y) / 120.0, 1.1);
  let foot = r * vec2f(cos(w), sin(w));
  let ground = groundHeight(foot);
  let height = mix(9.0, 17.0, a.z) * mix(0.75, 1.1, smoothstep(6.0, 20.0, r));
  let girth = height * mix(0.0055, 0.0100, a.w);
  let lean = (b.xy - 0.5) * 0.05;
  var out: Vertex;
  if (index < TRUNK) {
    let q = index / 6u;
    let c = corner(index % 6u);
    let up = pow((f32(q / 7u) + c.x) / 8.0, 1.4);
    let turn = (f32(q % 7u) + c.y) / 7.0 * 6.2831853;
    let ring = vec3f(cos(turn), 0, sin(turn));
    let flare = 1.0 + 0.7 * exp(-up * height / 0.25);
    let y = up * height * 0.97;
    out.world = vec3f(foot.x + lean.x * y, ground - 0.1 + y, foot.y + lean.y * y) + ring * girth * flare * (1.0 - 0.93 * up);
    out.normal = ring;
    out.uv = vec2f(turn, y);
    out.kind = 0.0;
  } else {
    let k = index - TRUNK;
    let bough = k / 12u;
    let h = random(tree * 977u + bough, 3u);
    let c = corner(k % 6u);
    let along = (f32((k / 6u) % 2u) + c.x) * 0.5;
    // Bare below; the crown starts higher on trees that grew in the shade.
    let start = mix(0.10, 0.34, b.z);
    let level = (f32(bough) + h.x) / 150.0;
    let up = start + (1.0 - start) * level * 0.985;
    let reach = height * 0.17 * pow(1.0 - level, 0.8) * mix(0.55, 1.15, h.y) * smoothstep(-0.02, 0.10, level) + 0.12;
    let turn = f32(bough) * 2.399963 + h.z;
    let d = vec3f(cos(turn), 0, sin(turn));
    let droop = mix(-0.12, 0.42, 1.0 - level) * mix(0.6, 1.3, h.w);
    let s = vec3f(-d.z, 0, d.x);
    let y = up * height;
    let width = reach * 0.36;
    out.world = vec3f(foot.x + lean.x * y, ground + y, foot.y + lean.y * y)
      + (d * along + vec3f(0, -droop * along + 0.35 * droop * along * along, 0)) * reach
      + s * (c.y - 0.5) * width + vec3f(0, -abs(c.y - 0.5) * 0.35 * width, 0);
    out.normal = normalize(vec3f(0, 1, 0) + 0.4 * d);
    out.uv = vec2f(along, c.y * 2.0 - 1.0);
    out.kind = 1.0 + h.x;
  }
  out.clip = project(camera, out.world);
  return out;
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let distance = length(in.world - camera.eye);
  var n = normalize(in.normal);
  var albedo = vec3f(0.0);
  if (in.kind > 0.5) {
    // Side twigs sweep outwards from the rib; needles fray their edges.
    let v = abs(in.uv.y);
    let u = in.uv.x;
    let sweep = u - 0.33 * v;
    let twig = abs(fract(sweep * 9.0 + 5.0 * in.kind) - 0.5) * 2.0;
    let edge = (1.0 - pow(u, 2.2)) * smoothstep(-0.02, 0.22, u) * (0.72 + 0.28 * sin(17.0 * sweep + 40.0 * in.kind));
    let fray = 0.22 * simplexNoise2(vec2f(u * 46.0, in.uv.y * 24.0) + in.kind * 31.0, 61u);
    if (v > edge || twig + fray > 0.86 - 0.35 * v || sweep < -0.02) { discard; }
    albedo = mix(vec3f(0.018, 0.034, 0.017), vec3f(0.045, 0.068, 0.028), fract(in.kind * 7.3));
    if (dot(n, camera.eye - in.world) < 0.0) { n = -n; }
  } else {
    let plates = simplexNoise2(vec2f(in.uv.x * 5.0, in.uv.y * 3.2), 62u) + 0.5 * simplexNoise2(vec2f(in.uv.x * 14.0, in.uv.y * 9.0), 63u);
    albedo = mix(vec3f(0.035, 0.026, 0.021), vec3f(0.15, 0.108, 0.082), smoothstep(-0.7, 0.9, plates));
  }
  var c = vec3f(0.0);
  let e = volumeLampIrradiance(lamp, in.world, n);
  c += albedo / 3.14159265 * e * 1.4;
  c += albedo * (SKY_LIGHT * (0.7 + 0.6 * n.y) + 0.5 * MOON * max(dot(n, MOON_DIRECTION), 0.0));
  return vec4f(haze(c, distance), axialDepth(camera, in.world));
}
