// Every frame, last: move what is shown towards the latest result. With `blend` 1 it is the result itself; less
// than that fades from one bake to the next instead of cutting.
struct Ease { count: u32, blend: f32 }
@group(0) @binding(0) var<storage, read> latest: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> shown: array<vec4f>;
@group(0) @binding(2) var<uniform> ease: Ease;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ease.count) { return; }
  if (ease.blend >= 1.0) { shown[id.x] = latest[id.x]; } else { shown[id.x] = mix(shown[id.x], latest[id.x], ease.blend); }
}
