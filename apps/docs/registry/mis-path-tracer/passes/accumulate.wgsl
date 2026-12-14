struct History { size: vec2u, index: u32 }
@group(0) @binding(0) var<storage,read> samples: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> mean: array<vec4f>;
@group(0) @binding(2) var<uniform> history: History;
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  if (any(tid.xy >= history.size)) { return; }
  let i = tid.x + tid.y * history.size.x;
  if (history.index == 0u) { mean[i] = samples[i]; return; }
  mean[i] += (samples[i]-mean[i]) / f32(history.index+1u);
}
