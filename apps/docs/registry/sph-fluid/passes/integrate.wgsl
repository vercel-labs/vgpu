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
  // Spend at most the remaining distance on each axis. Contact ends that
  // axis's motion at the exact wall, without subtracting a rounded distance.
  let p = positions[i].xyz;
  let travel = stepData.dt * v;
  let lower = travel <= -p;
  let upper = travel >= stepData.size - p;
  let contact = lower | upper;
  velocities[i] = vec4f(select(v, -stepData.restitution * v, contact), velocities[i].w);
  let origin = select(p, select(vec3f(0), stepData.size, upper), contact);
  positions[i] = vec4f(origin + select(travel, vec3f(0), contact), positions[i].w);
}
