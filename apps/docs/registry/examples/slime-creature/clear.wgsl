@group(0) @binding(0) var<storage, read_write> flux: array<u32>;
@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  flux[id.x] = 0u;
}
