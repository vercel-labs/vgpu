import { volumeSegmentStart, volumeSegmentStep } from "./segment.wgsl";
@group(0) @binding(0) var<storage, read_write> results: array<vec4f>;

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sigma = array(-1.0, 0.0, 1e-8, 0.001, 0.01, 0.5, 2.0, 100.0)[id.x % 8u];
  let d = (f32(id.x / 8u) - 1.0) / 16.0;
  let layer = volumeSegmentStep(volumeSegmentStart(), vec3f(1,0,0.5), sigma, d);
  results[id.x] = volumeSegmentStep(layer, vec3f(0,2,0.25), 0.6, 0.7);
}
