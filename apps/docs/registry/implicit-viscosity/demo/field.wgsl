@group(0) @binding(0) var<storage,read_write> field: array<u32>;
@group(0) @binding(1) var<uniform> clearField: u32;
@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&field)) { return; }
  if (clearField != 0u) { field[id.x] = 0u; }
  else { field[id.x] = bitcast<u32>(f32(field[id.x])/65536); }
}
