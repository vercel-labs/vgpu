import { ImplicitViscosityState } from "../implicit-viscosity.wgsl";
@group(0) @binding(0) var<storage, read_write> state: array<ImplicitViscosityState>;
@group(0) @binding(1) var<storage, read> stats: vec4f;
@group(0) @binding(2) var<storage, read_write> direction: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(4) var<uniform> advance: u32;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&state)) { return; }
  if (advance == 0u) {
    direction[i] = vec4f(state[i].z + stats.w * direction[i].xyz, 0);
    return;
  }
  velocities[i] += stats.w * direction[i];
  let r = state[i].residual - stats.w * state[i].product;
  let z = state[i].inverse * r;
  state[i].residual = r;
  state[i].z = z;
  state[i].dots = vec3f(dot(r,z),0,dot(r,r));
}
