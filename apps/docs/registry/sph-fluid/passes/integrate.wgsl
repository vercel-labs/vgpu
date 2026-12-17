struct Step { gravity: vec3f, dt: f32, size: vec3f, restitution: f32, radius: f32 }
@group(0) @binding(0) var<uniform> stepData: Step;
@group(0) @binding(1) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(3) var<storage, read> accelerations: array<vec4f>;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }
  let v = velocities[i].xyz + stepData.dt * (accelerations[i].xyz + stepData.gravity);
  let p = positions[i].xyz;
  // A fixed fraction of kernel support bounds advection for either viscosity
  // path. A quarter-width cap also leaves room to turn in thin domains.
  let reach = 0.25 * min(vec3f(stepData.radius), stepData.size);
  let limit = reach / stepData.dt;
  let bounded = clamp(v, -limit, limit);
  let band = reach * 1.000001; // Allow for f32 rounding of the speed cap.
  let outward = ((p <= band) & (bounded < vec3f(0))) |
                ((p >= stepData.size - band) & (bounded > vec3f(0)));
  let velocity = select(bounded, -stepData.restitution * bounded, outward);
  velocities[i] = vec4f(velocity, velocities[i].w);
  positions[i] = vec4f(p + stepData.dt * velocity, positions[i].w);
}
