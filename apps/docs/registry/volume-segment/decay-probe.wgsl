import { volumeSegmentStart, volumeSegmentStep } from "./segment.wgsl";

@group(0) @binding(0) var<storage, read_write> results: array<vec4f>;

// Parallel rays through a decaying glow, in three unit systems. Keep optical depth invariant.
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let radius = f32(id.x % 16u) * 0.2;
  let extinction = array(0.0, 0.0001, 0.19, 12.0)[(id.x / 16u) % 4u];
  let scale = array(0.001, 1.0, 1000.0)[(id.x / 64u) % 3u];
  let steps = array(36u, 48u, 144u, 256u)[id.x / 192u];
  let ds = 4.0 * scale / f32(steps);
  var ray = volumeSegmentStart();
  for (var i = 0u; i < steps; i++) {
    // A glow that halves every `scale` along the ray and falls off as a bell across it.
    let d = exp2(-radius * radius - (f32(i) + 0.5) * ds / scale) / scale;
    ray = volumeSegmentStep(ray, vec3f(1,0.5,0.25)*d, extinction*d, ds);
  }
  results[id.x] = ray;
}
