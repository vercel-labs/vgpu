struct Prediction { gravity: vec3f, dt: f32 }
@group(0) @binding(0) var<uniform> prediction: Prediction;
@group(0) @binding(1) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> accelerations: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> direction: array<vec4f>;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&velocities)) { return; }
  let b = velocities[i].xyz + prediction.dt * (prediction.gravity + accelerations[i].xyz);
  velocities[i] = vec4f(b, velocities[i].w);
  accelerations[i] = vec4f(0);
  direction[i] = vec4f(b, 0);
}
