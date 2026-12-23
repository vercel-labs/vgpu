// Put the scratch volume in its place in the recording.
import { VolumeLoop } from "../volume-loop.wgsl";
@group(0) @binding(0) var<uniform> loop_: VolumeLoop;
@group(0) @binding(1) var<uniform> slot: u32;
@group(0) @binding(2) var scratch: texture_3d<f32>;
@group(0) @binding(3) var recording: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3u(loop_.size);
  if (any(id >= n)) { return; }
  let stack = u32(loop_.stack);
  textureStore(recording, id + vec3u(0u, slot / stack, slot % stack) * n, textureLoad(scratch, id, 0));
}
