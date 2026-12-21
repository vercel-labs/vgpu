// The scene of the `pyramid-bloom` page: a few bright points and shapes on black, written as linear
// HDR into an `rgba16float` target so the bloom has something to spread. Fullscreen effect.
// Coordinates are in output heights from the centre (x to the right, y up), so the shapes keep their
// proportions at any aspect ratio. Every shape moves slowly. The scene is mirrored about the middle,
// where the page splits the picture: the left half is shown as it is and the right half through the
// bloom, so the same points sit on both sides and the eye compares like with like.

struct Settings {
  // Output size in pixels.
  resolution: vec2f,
  // Seconds.
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> settings: Settings;

// Coverage of a shape whose signed distance is `d` (negative inside), antialiased over one pixel.
fn cover(d: f32, pixel: f32) -> f32 {
  return 1.0 - smoothstep(-0.5 * pixel, 0.5 * pixel, d);
}

fn segmentDistance(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let ab = b - a;
  let h = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  return length(p - a - ab * h);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let size = settings.resolution;
  let pixel = 1.0 / size.y;
  // Everything is drawn in the right half (x >= 0) and mirrored about the seam.
  let p = vec2f(abs(uv.x - 0.5) * size.x / size.y, 0.5 - uv.y);
  let aspect = size.x / size.y;
  let t = settings.time;
  var color = vec3f(0.0);

  // Points: small discs far above 1, spread over half the width, each drifting on its own slow loop.
  let colors = array<vec3f, 6>(
    vec3f(1.0, 1.0, 1.0), vec3f(1.0, 0.55, 0.2), vec3f(0.3, 0.8, 1.0),
    vec3f(1.0, 0.3, 0.7), vec3f(0.5, 1.0, 0.45), vec3f(1.0, 0.85, 0.5),
  );
  for (var i = 0u; i < 6u; i++) {
    let f = f32(i);
    let base = vec2f((0.16 + 0.26 * f / 5.0) * aspect, 0.22 * sin(2.3 * f + 0.7));
    let drift = 0.05 * vec2f(sin(0.31 * t + 1.7 * f), cos(0.23 * t + 1.1 * f));
    let radius = 0.004 + 0.002 * f32(i % 3u);
    color += colors[i] * 24.0 * cover(length(p - base - drift) - radius, pixel);
  }

  // A thin ring on the seam, swaying a little up and down.
  let ringCentre = vec2f(0.0, 0.02 + 0.02 * sin(0.17 * t));
  color += vec3f(1.0, 0.6, 0.25) * 6.0 * cover(abs(length(p - ringCentre) - 0.15) - 0.003, pixel);

  // A short bar turning slowly, and a square outline further out.
  let barCentre = vec2f(0.2 * aspect, -0.32);
  let angle = 0.25 * t;
  let half = 0.12 * vec2f(cos(angle), sin(angle));
  color += vec3f(0.55, 0.75, 1.0) * 4.0 * cover(segmentDistance(p, barCentre - half, barCentre + half) - 0.004, pixel);

  let squareCentre = vec2f(0.3 * aspect, 0.25 + 0.03 * sin(0.4 * t));
  let q = abs(p - squareCentre) - vec2f(0.07);
  let box = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  color += vec3f(0.6, 1.0, 0.7) * 3.0 * cover(abs(box) - 0.003, pixel);

  return vec4f(color, 1.0);
}
