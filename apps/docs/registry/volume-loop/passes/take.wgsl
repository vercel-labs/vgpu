// Copy the source into a frame-sized scratch volume; past the end of the loop, laid over the frame it meets there.
import { VolumeLoop, volumeLoopMix } from "../volume-loop.wgsl";
struct Take { slot: u32, over: u32, progress: f32, fade: f32, start: vec3f, pad0: f32, finish: vec3f, pad1: f32 }
@group(0) @binding(0) var<uniform> loop_: VolumeLoop;
@group(0) @binding(1) var<uniform> take: Take;
@group(0) @binding(2) var source: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var recording: texture_3d<f32>;
@group(0) @binding(5) var scratch: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3u(loop_.size);
  if (any(id >= n)) { return; }
  let uv = (vec3f(id) + 0.5) / loop_.size;
  var value = textureSampleLevel(source, samp, uv, 0.0);
  if (take.over == 1u) {
    let stack = u32(loop_.stack);
    let first = textureLoad(recording, id + vec3u(0u, take.slot / stack, take.slot % stack) * n, 0);
    let way = take.finish - take.start;
    let order = clamp(dot(uv - take.start, way) / max(dot(way, way), 1e-9), 0.0, 1.0);
    value = mix(value, first, volumeLoopMix(take.progress, order, take.fade));
  }
  textureStore(scratch, id, value);
}
