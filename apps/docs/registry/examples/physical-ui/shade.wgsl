// Pass 3: lights the moulded surface into the canvas at device resolution.
// Normals come from the height field's slope; the lamp is a point light
// (Lambert + Blinn-Phong) dimmed by the soft shadow, the sky is a hemisphere
// dimmed by ambient occlusion, and lit LEDs add their own glow. ACES tone
// mapping, the sRGB transfer and a one-step dither finish it.

import { linearToSrgb3, tonemapAces } from "@vgpu/wgsl-std/color";
import { pcg2d } from "@vgpu/wgsl-std/hash";

struct Shade {
  /** Lamp position in canvas CSS px; z is its height above the tabletop. */
  lamp: vec3f,
  power: f32,
  /** Linear lamp colour, brightest channel 1. */
  color: vec3f,
  /** 1 renders the polished highlights, 0 keeps everything matte. */
  gloss: f32,
  /** Field size in CSS px. */
  size: vec2f,
  /** Content-space position of the canvas's top-left corner, to anchor the dither. */
  origin: vec2f,
  dpr: f32,
  exposure: f32,
}

@group(0) @binding(0) var field: texture_2d<f32>;
@group(0) @binding(1) var lighting: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> shade: Shade;

const PLASTIC = vec3f(0.74, 0.71, 0.66);
const TABLE = vec3f(0.5, 0.47, 0.43);
const ACCENT = vec3f(0.92, 0.1, 0.014);
const SKY = vec3f(0.58, 0.62, 0.7);

@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) position: vec4f) -> @location(0) vec4f {
  let texel = 1.0 / shade.size;
  let here = textureSampleLevel(field, samp, uv, 0.0);
  let left = textureSampleLevel(field, samp, uv - vec2f(texel.x, 0.0), 0.0).r;
  let right = textureSampleLevel(field, samp, uv + vec2f(texel.x, 0.0), 0.0).r;
  let up = textureSampleLevel(field, samp, uv - vec2f(0.0, texel.y), 0.0).r;
  let down = textureSampleLevel(field, samp, uv + vec2f(0.0, texel.y), 0.0).r;
  // Canvas y points down, so the surface normal's y flips with the slope.
  let normal = normalize(vec3f(-(right - left) * 0.5, -(down - up) * 0.5, 1.0));
  // Four bilinear taps around the texel: a tent blur that hides the march's jitter.
  let spread = texel * 0.75;
  let occlusion = 0.25 * (
    textureSampleLevel(lighting, samp, uv + vec2f(-spread.x, -spread.y), 0.0).rg +
    textureSampleLevel(lighting, samp, uv + vec2f(spread.x, -spread.y), 0.0).rg +
    textureSampleLevel(lighting, samp, uv + vec2f(-spread.x, spread.y), 0.0).rg +
    textureSampleLevel(lighting, samp, uv + vec2f(spread.x, spread.y), 0.0).rg);
  let shadow = occlusion.r;
  let ao = occlusion.g;

  let p = vec3f(uv * shade.size, here.r);
  let toLamp = shade.lamp - p;
  let distance = length(toLamp);
  let l = toLamp / distance;
  // Gentle falloff: the lamp is a soft box, not a bare bulb.
  let reach = 1.0 / (1.0 + (distance * distance) / (1100.0 * 1100.0));
  let radiance = shade.color * shade.power * reach;

  let accent = clamp(here.g, 0.0, 1.0);
  let part = smoothstep(0.02, 0.18, here.a);
  let albedo = mix(mix(TABLE, PLASTIC, part), ACCENT, accent);
  let diffuse = albedo * radiance * max(dot(normal, l), 0.0) * shadow;
  let ambient = albedo * SKY * (0.36 + 0.2 * normal.z) * ao;

  let halfway = normalize(l + vec3f(0.0, 0.0, 1.0));
  let gloss = clamp((here.a - 0.2) / 0.8, 0.0, 1.0) * shade.gloss;
  let shininess = mix(18.0, 140.0, gloss);
  let fresnel = mix(0.025, 0.06, gloss);
  let specular = radiance * shadow * fresnel * (shininess + 8.0) / 8.0 * pow(max(dot(normal, halfway), 0.0), shininess);
  // The satin sheen every moulded part has, even with gloss off.
  let sheen = radiance * shadow * 0.04 * pow(max(dot(normal, halfway), 0.0), 8.0);

  // LEDs are emitters: they keep their brightness whatever exposure the lamp needs.
  let glow = ACCENT * here.b * 2.4;
  let hdr = (diffuse + ambient + specular + sheen) * shade.exposure + glow;
  var color = linearToSrgb3(tonemapAces(hdr));
  let pixel = floor(position.xy + shade.origin * shade.dpr);
  let noise = pcg2d(bitcast<vec2u>(vec2i(pixel)));
  color += ((f32(noise.x & 0xffffu) + f32(noise.y & 0xffffu)) / 65535.0 - 1.0) / 255.0;
  return vec4f(color, 1.0);
}
