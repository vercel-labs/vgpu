@group(0) @binding(0) var<storage, read_write> counts: array<u32>;
@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = 2u * id.x;
  if (i < arrayLength(&counts)) { counts[i] = 0u; }
  if (i + 1u < arrayLength(&counts)) { counts[i+1u] = 0u; }
}
