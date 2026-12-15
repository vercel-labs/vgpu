struct Step { gravity: vec3f, dt: f32, size: vec3f, restitution: f32 }
@group(0) @binding(0) var<uniform> stepData: Step;
@group(0) @binding(1) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(3) var<storage, read> accelerations: array<vec4f>;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }
  let v = velocities[i].xyz + stepData.dt * (accelerations[i].xyz + stepData.gravity);
  let p = positions[i].xyz + stepData.dt * v;
  let bounded = clamp(p, vec3f(0), stepData.size);
  velocities[i] = vec4f(select(v, -stepData.restitution * v, bounded != p), velocities[i].w);
  positions[i] = vec4f(bounded, positions[i].w);
}
