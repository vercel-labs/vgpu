import { windBendMain, windDetailFlutter, windTriangleWave, windSmoothCurve } from "./length-preserving-wind-bend.wgsl";

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let i = u32(pixel.x);
  let t = (f32(i) - 8.0) / 8.0;
  let wave = windTriangleWave(t);
  if (pixel.y < 1.0) {
    let p = select(vec3f(-0.3, t, 0.4), vec3f(0), i == 8u);
    let wind = select(vec2f(0.15, -0.2), vec2f(0), i == 16u);
    return vec4f(windBendMain(p, wind, 0.5), wave);
  }
  let weights = vec2f(f32(i % 2u), f32((i / 2u) % 2u));
  let delta = windDetailFlutter(vec3f(0.6, 0, -0.8), t, vec2f(0.25, -0.125), weights);
  return vec4f(delta, windSmoothCurve(wave));
}
