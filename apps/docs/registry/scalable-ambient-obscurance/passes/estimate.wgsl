import { scalableAmbientPosition, scalableAmbientContribution } from "../obscurance.wgsl";
struct Settings { focal: f32, radius: f32, bias: f32, strength: f32 }
@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var depths: texture_2d<f32>;
@group(0) @binding(2) var halfDepth: texture_2d<f32>;
@group(0) @binding(3) var quarterDepth: texture_2d<f32>;
@group(0) @binding(4) var eighthDepth: texture_2d<f32>;

fn tangent(p: vec2i, size: vec2i, axis: vec2i, centre: vec3f) -> vec3f {
  let left = textureLoad(depths, max(p - axis, vec2i(0)), 0).r;
  let right = textureLoad(depths, min(p + axis, size - 1), 0).r;
  let backwards = abs(left + centre.z) < abs(right + centre.z);
  let side = select(1, -1, backwards);
  let point = scalableAmbientPosition(vec2f(p + axis * side), vec2f(size), select(right, left, backwards), settings.focal);
  return (point - centre) * f32(side);
}

fn sampleDepth(p: vec2i, h: f32) -> f32 {
  if (h >= 64.0) { return textureLoad(eighthDepth, p / 8, 0).r; }
  if (h >= 32.0) { return textureLoad(quarterDepth, p / 4, 0).r; }
  if (h >= 16.0) { return textureLoad(halfDepth, p / 2, 0).r; }
  return textureLoad(depths, p, 0).r;
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = vec2i(pixel.xy);
  let size = vec2i(textureDimensions(depths));
  let d = textureLoad(depths, p, 0).r;
  if (d <= 0.0) { return vec4f(1, 0, 0, 1); }
  let centre = scalableAmbientPosition(vec2f(p), vec2f(size), d, settings.focal);
  let dx = tangent(p, size, vec2i(1, 0), centre);
  let dy = tangent(p, size, vec2i(0, 1), centre);
  let normal = cross(dy, dx);
  let n = select(vec3f(0, 0, 1), normalize(normal), dot(normal, normal) > 0.0);
  let reach = settings.radius * settings.focal / d;
  let phi = f32((((30 * p.x) ^ p.y) + 10 * p.x * p.y) & 65535);
  var sum = 0.0;
  for (var i = 0; i < 9; i++) {
    let alpha = (f32(i) + 0.5) / 9.0;
    let h = reach * alpha;
    let theta = phi + 43.98229715 * alpha;
    let tap = vec2i(floor(pixel.xy + h * vec2f(cos(theta), sin(theta))));
    if (any(tap < vec2i(0)) || any(tap >= size)) { continue; }
    let z = sampleDepth(tap, h);
    if (z > 0.0) {
      let q = scalableAmbientPosition(vec2f(tap), vec2f(size), z, settings.focal);
      sum += scalableAmbientContribution(q - centre, n, d, settings.radius, settings.bias);
    }
  }
  return vec4f(saturate(1.0 - 2.0 * settings.strength * sum / 9.0), min(d, 65504.0), 0, 1);
}
