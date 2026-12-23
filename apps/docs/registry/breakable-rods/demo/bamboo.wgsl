// Bamboo: long pale fibres, a dark band at every joint, a waxy shine.
import { rodSkin } from "../breakable-rods.wgsl";
import { View, SUN, project, sunlight, finish } from "./shared.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var shown: texture_2d<f32>;
@group(0) @binding(2) var depths: texture_2d<f32>;
@group(0) @binding(3) var nearest: sampler;
struct Vertex { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) look: vec4f }
@vertex fn vs_main(@location(0) offset: vec3f, @location(1) across: vec3f, @location(2) stride: vec3f, @location(3) piece: u32, @location(4) look: vec3f) -> Vertex {
  let skin = rodSkin(shown, piece, offset, across, stride, 1.0);
  return Vertex(project(view, skin.place), skin.place, skin.across, vec4f(look, skin.whole));
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(view.eye - in.world);
  let tone = in.look.x;
  let along = in.look.y;
  let around = in.look.z;
  let fibre = simplexNoise2(vec2f(around * 5.0 + 40.0 * tone, along * 0.16), 3u) + 0.5 * simplexNoise2(vec2f(around * 14.0, along * 0.5 + 9.0 * tone), 4u);
  let joint = abs(fract(along / 5.0 + tone) - 0.5) * 5.0;
  var albedo = mix(vec3f(0.56, 0.345, 0.105), vec3f(0.40, 0.33, 0.095), smoothstep(0.7, 0.98, tone)) * (0.80 + 0.35 * tone + 0.13 * fibre);
  albedo = mix(albedo, vec3f(0.20, 0.115, 0.045), 0.75 * (1.0 - smoothstep(0.06, 0.20, joint)));
  // Fresh wood shows where it broke.
  albedo = mix(vec3f(0.74, 0.59, 0.36), albedo, smoothstep(0.35, 0.85, in.look.w));
  let sun = max(dot(n, SUN), 0.0) * sunlight(depths, nearest, in.world + 0.006 * n, in.clip.xy);
  let h = normalize(SUN + v);
  var c = (albedo * sun + 0.10 * pow(max(dot(n, h), 0.0), 38.0) * min(sun * 4.0, 1.0)) * vec3f(3.1, 2.55, 1.95);
  let near = 0.45 + 0.55 * smoothstep(0.0, 0.5, in.world.y);
  c += albedo * near * mix(vec3f(0.40, 0.20, 0.12), vec3f(0.24, 0.34, 0.50), 0.5 + 0.5 * n.y);
  return finish(view, c, in.clip.xy);
}
