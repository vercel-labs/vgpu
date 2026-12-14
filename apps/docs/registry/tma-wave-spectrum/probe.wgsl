import { tmaSpectrum, tmaDirectionalSpreading, TmaParams } from "./tma-wave-spectrum.wgsl";
@group(0) @binding(0) var<uniform> params: TmaParams;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let k = (frag.xy - vec2f(12.5)) * 0.021;
  return vec4f(tmaSpectrum(k, params), tmaDirectionalSpreading(frag.x * 0.12, frag.y * 0.25 - 3.0, params), 0, 1);
}
