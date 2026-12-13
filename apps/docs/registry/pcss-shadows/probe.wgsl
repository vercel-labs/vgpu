import { pcssBias, PcssOptions, pcssShadow, pcssShadowRotated, pcfShadow, pcssRadius } from "./pcss.wgsl";
@group(0) @binding(0) var depths: texture_2d<f32>;
@group(0) @binding(1) var nearest: sampler;
@group(0) @binding(2) var<uniform> settings: PcssOptions;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  if (settings.width == 10.0) {
    let uvFar = vec2f(0.85);
    return vec4f(pcssShadow(depths, nearest, uvFar, 9.003, settings),
      pcssShadow(depths, nearest, uvFar, 9.02, settings),
      pcssBias(12.0, 0.25, 2.0, 0.002, 10u), 1048576.0 * pcssBias(12.0, 0.0, 0.0, 0.0, 23u));
  }
  let uv = (p.xy - 1.0) / 32.0;
  return vec4f(pcssShadow(depths, nearest, uv, 6.0, settings),
    pcfShadow(depths, nearest, uv, 4.0, 0.125), pcssRadius(6.0, 3.0, settings),
    pcssShadowRotated(depths, nearest, uv, 6.0, settings, vec2f(0.0, 1.0)));
}
