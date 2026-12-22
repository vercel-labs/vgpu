// Fill the box with still, clean air, moving with the wind.
import { FireSmokeGas } from "../fire-smoke-solver.wgsl";
@group(0) @binding(0) var<uniform> medium: FireSmokeGas;
@group(0) @binding(1) var gasOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(2) var velocityOut: texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var<storage, read_write> pressure: array<f32>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(velocityOut);
  if (any(id >= n)) { return; }
  textureStore(gasOut, min(id, n - 2u), vec4f(0.0));
  textureStore(velocityOut, id, vec4f(medium.wind, 0.0));
  let i = id.x + n.x * (id.y + n.y * id.z);
  if (i < arrayLength(&pressure)) { pressure[i] = 0.0; }
}
