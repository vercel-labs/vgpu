// Exposure, bloom, a film curve, darker corners, and a grain that hides banding.
import { Frame, dither } from "../shared.wgsl";
import { FilmicToneCurvesHable, filmicToneCurvesHable } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var sceneMap: texture_2d<f32>;
@group(0) @binding(2) var glowMap: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var meterMap: texture_2d<f32>;
@group(0) @binding(5) var<uniform> glow: vec4f;
@group(0) @binding(6) var<uniform> curve: FilmicToneCurvesHable;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = position.xy / frame.size;
  var c = textureLoad(sceneMap, vec2i(position.xy), 0).rgb + textureSampleLevel(glowMap, linear, uv, 0.0).rgb * glow.y;
  let o = (uv - 0.5) * vec2f(1.0, 0.86);
  c *= textureLoad(meterMap, vec2i(0), 0).x * (1.0 - 0.55 * smoothstep(0.10, 0.75, dot(o, o) * 1.6));
  // Colours leak into each other before the curve and part again after it, as in film: what is too
  // bright to show turns from orange to yellow to white.
  c = mix(c, vec3f(dot(c, vec3f(1.0 / 3.0))), 0.20);
  c = filmicToneCurvesHable(c, curve);
  c = mix(vec3f(dot(c, vec3f(1.0 / 3.0))), c, 1.30);
  c = pow(saturate(c), vec3f(1.0 / 2.2));
  return vec4f(c + (dither(position.xy, frame.index) - 0.5) * 0.015, 1.0);
}
