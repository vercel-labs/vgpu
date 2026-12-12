import { ThicknessTranslucencyParams, thicknessTranslucency } from "./thickness-translucency.wgsl";
@group(0) @binding(0) var<storage, read_write> output: array<f32>;
@group(0) @binding(1) var<uniform> settings: ThicknessTranslucencyParams;
@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  let t = f32(id.x) / 63.0;
  let l = normalize(vec3f(0.3, 0, t - 0.6));
  output[id.x] = thicknessTranslucency(vec3f(0, 0.6, 0.8), l, vec3f(0, 0, 1), 1.0 - t, settings);
}
