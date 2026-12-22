// Logs, stones and charcoal.
import { Camera, Props, GLOW_REFERENCE, MOON, MOON_DIRECTION, SKY_LIGHT, project, axialDepth, seenPastLog } from "../campfire.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { blackbodyColor } from "../../../blackbody-color/blackbody-color.wgsl";
import { simplexNoise3 } from "../../../simplex-noise/simplex-noise.wgsl";
import { cellularNoise2 } from "../../../cellular-noise/cellular-noise.wgsl";
import { ggxSpecular, ggxAlphaFromRoughness } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> props: Props;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;

struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) baked: vec4f,
  @location(3) @interpolate(flat, either) part: u32,
}
@vertex fn vs_main(@location(0) point: vec4f, @location(1) packed: u32, @location(2) normal: vec4f, @location(3) baked: vec4f) -> Vertex {
  return Vertex(project(camera, point.xyz), point.xyz, normal.xyz, baked, packed >> 16u);
}

struct Material { albedo: vec3f, roughness: f32, glow: vec3f }
struct Bark { height: f32, crack: f32, grain: f32, coarse: f32, out: vec3f }

fn blackened(char: f32, coarse: f32) -> f32 { return smoothstep(0.22, 0.52, char + 0.13 * coarse); }
fn bark(p: vec3f, part: u32, char: f32) -> Bark {
  let log = props.logs[part];
  let axis = normalize(log.b - log.a);
  let side = normalize(cross(axis, vec3f(0.31, 0.11, 0.94)));
  let other = cross(axis, side);
  let q = p - log.a;
  let along = dot(q, axis);
  let out = vec2f(dot(q, side), dot(q, other));
  var b: Bark;
  b.out = q - axis * along;
  b.grain = simplexNoise3(vec3f(out * 150.0, along * 9.0), 3u + part);
  b.coarse = simplexNoise3(vec3f(out * 42.0, along * 5.0), 13u + part);
  // Charred wood splits into blocks: long across the grain, short along it.
  let blocks = cellularNoise2(vec2f(along / 0.027 + 0.35 * b.coarse, atan2(out.y, out.x) * log.radius / 0.018 + 0.22 * b.grain));
  b.crack = 1.0 - smoothstep(0.02, 0.24, blocks.f2 - blocks.f1);
  let c = blackened(char, b.coarse);
  b.height = c * (0.0020 * (1.0 - smoothstep(0.15, 0.75, blocks.f1)) - 0.0030 * b.crack) + 0.0009 * b.grain + 0.0026 * b.coarse * (1.0 - 0.5 * c);
  return b;
}
fn graniteHeight(p: vec3f, part: u32) -> f32 {
  let q = p + vec3f(f32(part) * 0.31, 0, 0);
  return 0.0042 * simplexNoise3(q * 11.0, 21u) + 0.0024 * simplexNoise3(q * 34.0, 22u) + 0.0010 * simplexNoise3(q * 95.0, 23u);
}
// Where the noise changes sign: a net of thin splits across the coal.
fn split(p: vec3f) -> f32 { return 1.0 - smoothstep(0.02, 0.16, abs(simplexNoise3(p * 62.0, 33u))); }
fn coalHeight(p: vec3f) -> f32 { return 0.0010 * simplexNoise3(p * 120.0, 32u) - 0.0018 * split(p); }
fn relief(p: vec3f, part: u32, char: f32) -> f32 {
  if (part < 8u) { return bark(p, part, char).height; }
  if (part < 8u + props.stoneCount) { return graniteHeight(p, part); }
  return coalHeight(p);
}
// Tilt a normal by the slope of the relief, measured over about a pixel so distant detail stays calm.
fn bump(p: vec3f, n: vec3f, part: u32, char: f32, reach: f32) -> vec3f {
  let t = normalize(cross(n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(n.y) > 0.7)));
  let b = cross(n, t);
  let h = relief(p, part, char);
  let slope = vec2f(relief(p + t * reach, part, char), relief(p + b * reach, part, char)) - h;
  return normalize(n - (t * slope.x + b * slope.y) / reach);
}

fn wood(p: vec3f, n: vec3f, part: u32, baked: vec4f) -> Material {
  let log = props.logs[part];
  let axis = normalize(log.b - log.a);
  let b = bark(p, part, baked.z);
  let char = blackened(baked.z, b.coarse);
  let sawn = smoothstep(0.75, 0.93, abs(dot(n, axis)));
  let rings = 0.5 + 0.5 * sin(length(b.out) * 1900.0 + 5.0 * b.coarse);
  let rind = mix(vec3f(0.095, 0.058, 0.036), vec3f(0.23, 0.145, 0.085), smoothstep(-0.7, 0.8, b.coarse + 0.5 * b.grain));
  let raw = mix(rind, mix(vec3f(0.30, 0.17, 0.085), vec3f(0.42, 0.26, 0.14), rings), sawn);
  let black = vec3f(0.021, 0.0185, 0.0175) * (1.0 + 0.6 * b.grain) * (1.0 - 0.6 * b.crack);
  let ash = smoothstep(0.30, 0.95, simplexNoise3(p * 31.0, 7u) + 0.35 * b.grain + 0.3 * n.y) * (1.0 - b.crack) * char;
  var m: Material;
  m.albedo = mix(mix(raw, black, char), vec3f(0.24, 0.225, 0.21), 0.5 * ash);
  m.roughness = mix(0.74, 0.62, char);
  // The cracks nearest the bed still burn inside; the draught makes them breathe.
  let draught = 0.72 + 0.28 * simplexNoise3(p * 9.0 + vec3f(0, -0.6 * camera.time, 0), 5u);
  let near = exp(-pow(length(p.xz) / 0.17, 2.0)) * (1.0 - smoothstep(0.08, 0.36, p.y));
  let heat = char * clamp(1.4 * baked.y + 0.5 * near - 0.08, 0.0, 1.0) * draught;
  let deep = smoothstep(0.25, 1.0, b.crack) * heat + 0.30 * smoothstep(0.5, 0.95, heat) * (1.0 - ash);
  m.glow = blackbodyColor(830.0 + 470.0 * deep, GLOW_REFERENCE) * 14.0 * deep;
  return m;
}

fn granite(p: vec3f, n: vec3f, part: u32) -> Material {
  let shift = vec3f(f32(part) * 3.7, 0, 0);
  let broad = simplexNoise3(p * 11.0 + shift, 24u);
  let middle = simplexNoise3(p * 34.0 + shift, 25u);
  let mica = smoothstep(0.25, 0.7, simplexNoise3(p * 210.0 + shift, 26u));
  let tone = fract(sin(f32(part) * 12.9898) * 43758.5453);
  var c = mix(vec3f(0.165, 0.155, 0.148), vec3f(0.31, 0.285, 0.255), 0.5 + 0.35 * broad + 0.2 * middle);
  c *= mix(0.72, 1.12, tone);
  c = mix(c, vec3f(0.075, 0.072, 0.07), 0.55 * mica * step(0.0, middle));
  c = mix(c, vec3f(0.42, 0.40, 0.37), 0.4 * mica * step(middle, -0.25));
  // Soot where flames lick the inner faces.
  let inward = clamp(dot(n, normalize(vec3f(-p.x, 0.12, -p.z))), 0.0, 1.0);
  let soot = smoothstep(0.35, 0.95, inward + 0.22 * middle) * smoothstep(0.02, 0.09, p.y + 0.02 * broad) * f32(length(p.xz) < 0.6);
  c = mix(c, vec3f(0.018), 0.82 * soot);
  c *= mix(0.55, 1.0, smoothstep(0.0, 0.035, p.y + 0.012 * middle));
  return Material(c, 0.68, vec3f(0.0));
}

fn charcoal(p: vec3f, n: vec3f) -> Material {
  let broad = simplexNoise3(p * 26.0 + vec3f(0, -0.13 * camera.time, 0), 31u);
  let fine = simplexNoise3(p * 120.0, 32u);
  let crack = split(p);
  let r = length(p.xz) / 0.27;
  // Tops skin over with ash; sides and gaps show the heat.
  let cover = smoothstep(0.1, 0.9, n.y + 0.35 * fine + 0.3 * broad);
  let heat = clamp(1.08 - 0.72 * r * r + 0.34 * broad, 0.0, 1.0) * mix(1.0, 0.42, cover * (1.0 - crack));
  var m: Material;
  m.albedo = mix(vec3f(0.016), vec3f(0.33, 0.31, 0.29), 0.75 * cover * smoothstep(-0.4, 0.5, fine + broad));
  m.roughness = 0.8;
  m.glow = blackbodyColor(820.0 + 520.0 * heat, GLOW_REFERENCE) * 9.0 * heat;
  return m;
}

@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  var n = normalize(in.normal);
  let v = normalize(camera.eye - in.world);
  var m: Material;
  let stones = props.stoneCount;
  if (in.part < 8u) { m = wood(in.world, n, in.part, in.baked); }
  else if (in.part < 8u + stones) { m = granite(in.world, n, in.part); }
  else { m = charcoal(in.world, n); }
  n = bump(in.world, n, in.part, in.baked.z, max(0.0007, 1.6 * axialDepth(camera, in.world) / (camera.focal * camera.size.y)));
  n = normalize(n + v * max(0.0, 0.03 - dot(n, v)));
  let alpha = ggxAlphaFromRoughness(m.roughness);
  var c = m.glow;
  var seen = 1.0;
  for (var k = 0u; k < 8u; k++) {
    if (k != in.part) { seen *= seenPastLog(in.world + n * 0.004, lamp, props.logs[k]); }
  }
  let e = volumeLampIrradiance(lamp, in.world, n) * seen;
  let l = normalize(lamp.position - in.world);
  var reflect_ = m.albedo / 3.14159265;
  if (dot(n, l) > 0.0) { reflect_ += ggxSpecular(n, v, l, alpha, vec3f(0.04)); }
  c += e * reflect_;
  // The bed's own light, baked for its place and its shadows.
  c += m.albedo * blackbodyColor(1180.0, GLOW_REFERENCE) * 5.5 * in.baked.y * in.baked.y;
  let ambient = in.baked.x * in.baked.x;
  c += m.albedo * SKY_LIGHT * ambient * (0.6 + 0.4 * n.y);
  let moon = dot(n, MOON_DIRECTION);
  if (moon > 0.0) {
    c += (m.albedo / 3.14159265 + ggxSpecular(n, v, MOON_DIRECTION, alpha, vec3f(0.04))) * MOON * moon * smoothstep(0.35, 0.9, in.baked.x);
  }
  return vec4f(c, axialDepth(camera, in.world));
}
