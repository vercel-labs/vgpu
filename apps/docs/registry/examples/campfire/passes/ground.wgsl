// The forest floor: rings of quads around the fire, close together near it and far apart in the dark.
import { Camera, GLOW_REFERENCE, MOON, MOON_DIRECTION, SKY_LIGHT, project, axialDepth, shadeUv, haze, groundHeight } from "../campfire.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { blackbodyColor } from "../../../blackbody-color/blackbody-color.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
import { cellularNoise2 } from "../../../cellular-noise/cellular-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var shade: texture_2d<f32>;
@group(0) @binding(3) var around: sampler;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;

struct Vertex { @builtin(position) clip: vec4f, @location(0) world: vec3f }
@vertex fn vs_main(@builtin(vertex_index) index: u32) -> Vertex {
  let quad = index / 6u;
  var corner = vec2u(0u);
  switch index % 6u {
    case 1u, 3u: { corner = vec2u(1u, 0u); }
    case 2u, 5u: { corner = vec2u(0u, 1u); }
    case 4u: { corner = vec2u(1u, 1u); }
    default: {}
  }
  let ring = f32(quad / 160u + corner.x) / 110.0;
  let w = f32(quad % 160u + corner.y) / 160.0 * 6.2831853;
  let r = 48.0 * (0.04 * ring + 0.96 * pow(ring, 4.0));
  let p = r * vec2f(cos(w), sin(w));
  let world = vec3f(p.x, groundHeight(p), p.y);
  return Vertex(project(camera, world), world);
}
fn relief(p: vec2f, near: f32) -> f32 {
  var h = 0.011 * simplexNoise2(p * 9.0, 44u);
  if (near > 0.0) {
    let clod = cellularNoise2(p * 42.0 + 0.6 * simplexNoise2(p * 17.0, 46u));
    h += near * (0.0055 * simplexNoise2(p * 31.0, 45u) + 0.0052 * (0.5 - clod.f1) + 0.0016 * simplexNoise2(p * 120.0, 47u));
  }
  return h;
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let p = in.world.xz;
  let r = length(p);
  let distance = length(camera.eye - in.world);
  let near = 1.0 - smoothstep(3.5, 7.0, distance);
  let e = max(0.0012, 0.0007 * distance);
  let h = relief(p, near);
  let slope = vec2f(relief(p + vec2f(e, 0), near) - h, relief(p + vec2f(0, e), near) - h) / e;
  let base = normalize(cross(dpdy(in.world), dpdx(in.world)));
  let n = normalize(select(base, -base, base.y < 0.0) - vec3f(slope.x, 0.0, slope.y));
  let patches = simplexNoise2(p * 2.3, 48u);
  let fine = simplexNoise2(p * 64.0, 49u);
  var albedo = mix(vec3f(0.052, 0.034, 0.022), vec3f(0.125, 0.078, 0.046), smoothstep(-0.8, 0.9, patches + 0.4 * fine));
  albedo *= 0.75 + 45.0 * clamp(h, -0.006, 0.010);
  // Inside the ring: pale ash over soot, warm where embers show through.
  let pit = 1.0 - smoothstep(0.30, 0.40, r + 0.03 * patches + 0.012 * fine);
  let ash = smoothstep(-0.35, 0.65, simplexNoise2(p * 21.0, 50u) + 0.5 * fine);
  albedo = mix(albedo, mix(vec3f(0.03), vec3f(0.27, 0.255, 0.24), ash), pit);
  albedo = mix(albedo, albedo * 0.42, (1.0 - pit) * (1.0 - smoothstep(0.36, 0.66, r + 0.05 * patches)));
  var c = vec3f(0.0);
  let seen = textureSampleLevel(shade, around, shadeUv(in.world.xz), 0.0).r;
  let light = volumeLampIrradiance(lamp, in.world, n);
  c += albedo / 3.14159265 * light * seen;
  let heat = pit * clamp(1.1 - 13.0 * r * r + 0.5 * simplexNoise2(p * 38.0 + vec2f(0, 0.1 * camera.time), 51u), 0.0, 1.0);
  c += blackbodyColor(820.0 + 470.0 * heat, GLOW_REFERENCE) * 13.0 * heat;
  let shelter = smoothstep(0.35, 0.75, r);
  c += albedo * (SKY_LIGHT + MOON / 3.14159265 * max(dot(n, MOON_DIRECTION), 0.0) * smoothstep(-0.2, 0.5, simplexNoise2(p * 0.55, 52u))) * shelter;
  return vec4f(haze(c, distance), axialDepth(camera, in.world));
}
