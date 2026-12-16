@group(0) @binding(0) var<storage, read> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> field: array<f32>;

// Four samples per world unit, x fastest. Only the inlet needs meshing.
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&field)) { return; }
  let p = vec3f(vec3u(i % 29u, i / 29u % 57u, i / 1653u)) * 0.25;
  var sum = 0.0;
  for (var j = 0u; j < arrayLength(&positions); j++) {
    let d = p - positions[j].xyz;
    let w = max(0.0, 1.0 - dot(d, d) * 1.9);
    sum += w * w * w;
  }
  field[i] = sum;
}
