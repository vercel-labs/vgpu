import { tonalArtMapWeights, tonalArtMapBlend } from "./hatching.wgsl";

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let w = tonalArtMapWeights((floor(p.x) - 12.0) / 96.0);
  let ink = array<f32, 6>(0.1, 0.35, 0.4, 0.6, 0.72, 0.96);
  if (p.y < 1.0) { return vec4f(w[0], w[1], w[2], w[3]); }
  return vec4f(w[4], w[5], tonalArtMapBlend(w, ink), 1.0);
}
