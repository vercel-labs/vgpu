// Exposure, a film-like curve, a little vignette and grain.
import { FilmicToneCurvesHable, filmicToneCurvesHable } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
import { pcgHash2d } from "../../../pcg-hash/pcg-hash.wgsl";
struct Finish { size: vec2f, exposure: f32, seed: u32 }
@group(0) @binding(0) var<uniform> finish: Finish;
@group(0) @binding(1) var<uniform> curve: FilmicToneCurvesHable;
@group(0) @binding(2) var image: texture_2d<f32>;
fn encode(c: vec3f) -> vec3f {
  return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308));
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / finish.size - 0.5;
  var c = textureLoad(image, vec2i(pos.xy), 0).rgb * finish.exposure;
  c *= 1.0 - 0.28 * smoothstep(0.15, 0.95, dot(uv, uv) * 1.6);
  // Very bright light stops being pure in colour: each channel spills a little into the others.
  c = vec3f(dot(c, vec3f(0.945, 0.045, 0.01)), dot(c, vec3f(0.028, 0.95, 0.022)), dot(c, vec3f(0.012, 0.045, 0.943)));
  c = saturate(filmicToneCurvesHable(c, curve));
  let h = vec2f(pcgHash2d(vec2u(pos.xy) + vec2u(finish.seed, 0u)) >> vec2u(8u)) / 16777216.0;
  let grain = (h.x + h.y - 1.0) * 0.008;
  return vec4f(encode(c) + grain, 1.0);
}
