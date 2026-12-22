import { volumeSegmentStart, volumeSegmentStep } from "../segment.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy - 0.5 * view.size) / min(view.size.y, view.size.x * 0.7);
  let shift = 0.19 + 0.08 * sin(view.time);
  let a = p - vec2f(shift, 0.0);
  let b = p + vec2f(shift, 0.0);
  // Chord length through each sphere. The blue absorber sits in front of the emitter.
  let near = 2.0 * sqrt(max(0.0, 0.1225 - dot(a,a)));
  let far = 2.0 * sqrt(max(0.0, 0.1225 - dot(b,b)));
  let front = volumeSegmentStep(volumeSegmentStart(), vec3f(0.1,1.8,3.7), 4.0, near);
  let ray = volumeSegmentStep(front, vec3f(1.4,0.64,0.11), 0.0, far);
  let grid = floor(p * 12.0);
  let background = 0.06 + 0.16 * fract(0.5 * (grid.x + grid.y));
  return vec4f(ray.rgb + ray.w * background, 1.0);
}
