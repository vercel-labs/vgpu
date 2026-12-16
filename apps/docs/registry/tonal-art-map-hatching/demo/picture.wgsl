import { tonalArtMapWeights, tonalArtMapBlend } from "../hatching.wgsl";

struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var atlas: texture_2d_array<f32>;
@group(0) @binding(2) var tile: sampler;

// A rippled sheet: keep UVs on the sheet as the camera moves and the light turns.
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let t = view.time;
  let uv = (p.xy - 0.5 * view.size) / view.size.y * (1.1 + 0.6 * sin(t * 0.65));
  let x = uv.x + 0.15 * sin(t * 0.5);
  let y = uv.y + 0.22 * sin(3.6 * x + 0.6) + 0.12 * x;
  let wave = 10.0 * y + 1.2 * sin(y * 4.0 + x * 3.0);
  let normal = normalize(vec3f(0.6 * cos(3.6 * x + 0.6) * cos(wave), cos(wave), 0.52));
  let light = normalize(vec3f(0.55 * sin(t), -0.85, 0.5));
  let tone = clamp(0.75 - 0.72 * dot(normal, light), 0.0, 1.0);
  let st = vec2f(x, y + 0.03 * sin(wave)) * 2.0;
  var ink: array<f32, 6>;
  for (var i = 0; i < 6; i++) {
    ink[i] = textureSample(atlas, tile, st, i).r;
  }
  let paper = tonalArtMapBlend(tonalArtMapWeights(tone), ink);
  return vec4f(mix(vec3f(0.06, 0.09, 0.15), vec3f(1.0, 0.97, 0.88), paper), 1.0);
}
