export const TWO_PI: f32 = 6.28318530718;
export const N: u32 = 256u;
export const LOG2N: u32 = 8u;
export const GRAVITY: f32 = 9.81;

export struct SimParams {
  windDir: vec2f,
  windSpeed: f32,
  amplitude: f32,
  patchSize: f32,
  time: f32,
  // Wave numbers kept by the initial spectrum, rad/m: a cell keeps its energy when
  // band.x <= |k| < band.y. Default (0, 1e30): every cell.
  band: vec2f,
  // `l` of the small-wave factor exp(-|k|^2 l^2), metres. Negative (TypeScript sends -1 while the
  // option was never given): use patchSize / 2000, as the example does.
  smallWaveCutoff: f32,
  // Added to the hash input as seed * 0x9e3779b9 (wrapping). 0 gives the example's random numbers.
  seed: u32,
  depth: f32, // metres; zero selects deep water
}
