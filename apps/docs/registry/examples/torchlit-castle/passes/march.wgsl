// Walk each ray through the dust and the mist, and collect their light.
import { Frame, dither, viewRay } from "../shared.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../../volume-segment/segment.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var guideMap: texture_2d<f32>;
@group(0) @binding(2) var air: texture_3d<f32>;
@group(0) @binding(3) var lightVolume: texture_3d<f32>;
@group(0) @binding(4) var grain: texture_3d<f32>;
@group(0) @binding(5) var linear: sampler;
@group(0) @binding(6) var tiled: sampler;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let guide = textureLoad(guideMap, vec2i(position.xy), 0);
  let ray = viewRay(frame, position.xy / frame.half);
  let eye = frame.eye.xyz;
  let span = vec3f(textureDimensions(air)) * frame.cell;
  let corner = vec3f(-0.5 * span.x, 0.0, -0.5 * span.z);
  let t0 = (corner - eye) / ray;
  let t1 = (corner + span - eye) / ray;
  let near = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), max(min(t0.z, t1.z), 0.0));
  var far = min(max(t0.x, t1.x), min(max(t0.y, t1.y), max(t0.z, t1.z)));
  if (guide.w > 0.0) { far = min(far, guide.w); }
  var front = volumeSegmentStart();
  if (near >= far) { return front; }
  let steps = select(44u, 20u, frame.low == 1u);
  let stride = (far - near) / f32(steps);
  let start = near + stride * dither(position.xy, frame.index);
  for (var i = 0u; i < steps; i++) {
    let p = eye + ray * (start + f32(i) * stride);
    let uvw = (p - corner) / span;
    let edge = uvw * (1.0 - uvw);
    let fade = smoothstep(0.0, 0.05, edge.x) * smoothstep(0.0, 0.05, edge.z) * (1.0 - smoothstep(0.75, 1.0, uvw.y));
    var dust = textureSampleLevel(air, linear, uvw, 0.0).w;
    let coarse = textureSampleLevel(grain, tiled, p * 0.052 + vec3f(0.0, -frame.time * 0.010, 0.0), 0.0).x;
    if (dust > 0.004) {
      let fine = textureSampleLevel(grain, tiled, p * 0.17 + vec3f(0.013, -0.03, 0.007) * frame.time, 0.0).x;
      dust *= smoothstep(0.18, 0.80, coarse * 0.55 + fine * 0.55) * 1.7;
    }
    // Mist hugs the ground around the hill, and a thin haze hangs everywhere.
    let mist = exp(-p.y * 0.62) * smoothstep(17.0, 34.0, length(p.xz)) * smoothstep(0.25, 0.75, coarse) * 0.075;
    let density = (dust * 0.42 + mist + 0.008 * exp(-p.y * 0.16) * (0.5 + coarse)) * fade;
    front = volumeSegmentStep(front, textureSampleLevel(lightVolume, linear, uvw, 0.0).rgb * 0.95 * density, density, stride * length(ray));
    if (front.a < 0.01) { break; }
  }
  return front;
}
