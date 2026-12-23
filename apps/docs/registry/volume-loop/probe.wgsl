// Read the loop along a line, for the tests.
import { VolumeLoop, volumeLoopSample } from "./volume-loop.wgsl";
struct Probe { start: vec3f, time: f32, along: vec3f, pad: f32, motion: vec3f, pad2: f32 }
@group(0) @binding(0) var<uniform> loop_: VolumeLoop;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var recording: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<storage, read_write> results: array<vec4f>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let uv = probe.start + probe.along * (f32(id.x) + 0.5) / 64.0;
  results[id.x] = volumeLoopSample(loop_, recording, samp, uv, probe.time, probe.motion);
}
