import { tmaSpectrum, TmaParams } from "../tma-wave-spectrum.wgsl";
import { pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var<uniform> params: TmaParams;
@group(0) @binding(1) var<storage, read_write> initial: array<vec4f>;

fn coefficient(cell: vec2i) -> vec2f {
  let dk = 6.28318530718 / params.patchSize;
  let h = pcgHash3d(vec3u(bitcast<vec2u>(cell), params.seed));
  let normal = sqrt(-2.0 * log(max(1e-7, pcgHashToUnit(h.x)))) * cos(6.28318530718 * pcgHashToUnit(h.y));
  let phase = 6.28318530718 * pcgHashToUnit(h.z);
  // The FFT divides by N², and uses +omega*t, hence travel opposite the stored wave vector.
  let amplitude = 65536.0 * dk * sqrt(0.5 * tmaSpectrum(-vec2f(cell) * dk, params));
  return amplitude * normal * vec2f(cos(phase), sin(phase));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let index = gid.y * 256u + gid.x;
  if (gid.x == 0u || gid.y == 0u) {
    initial[index] = vec4f(0);
    return;
  }
  let cell = vec2i(gid.xy) - vec2i(128);
  initial[index] = vec4f(coefficient(cell), coefficient(-cell) * vec2f(1, -1));
}
