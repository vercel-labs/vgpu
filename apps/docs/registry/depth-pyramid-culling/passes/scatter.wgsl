@group(0) @binding(0) var<uniform> grid: vec4u;
@group(0) @binding(1) var<storage, read> flags: array<u32>;
@group(0) @binding(2) var<storage, read> slots: array<u32>;
@group(0) @binding(3) var<storage, read_write> visible: array<u32>;
@compute @workgroup_size(128) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < grid.z && flags[id.x] != 0u) { visible[slots[id.x]] = id.x; }
}
