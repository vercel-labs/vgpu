// Stationary progressive sampling needs no filtering or motion lookup.
struct ProgressiveParams { reciprocalCount: f32 }
@group(0) @binding(0) var current: texture_2d<f32>;
@group(0) @binding(1) var history: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: ProgressiveParams;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let now = textureLoad(current,p,0);
  if (params.reciprocalCount == 1.0) { return now; }
  let mean = textureLoad(history,p,0).rgb;
  return vec4f(mean + (now.rgb-mean)*params.reciprocalCount,now.a);
}
