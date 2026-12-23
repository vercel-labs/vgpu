// The plain average of a resting view, one band of rows at a time. It never sees any of
// the shortcuts taken for a moving one.
struct Settle { width: u32, rows: u32, first: u32, count: u32 }
@group(0) @binding(0) var<storage,read> samples: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> mean: array<vec4f>;
@group(0) @binding(2) var<uniform> settle: Settle;
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= settle.width || id.y >= settle.rows) { return; }
  let i = id.x+id.y*settle.width;
  let o = i+settle.first*settle.width;
  if (o >= arrayLength(&mean)) { return; }
  if (settle.count == 0u) { mean[o] = samples[i]; return; }
  mean[o] += (samples[i]-mean[o])/f32(settle.count+1u);
}
