// The Vercel X logomark, rasterized once into the 1024² mask that the rest of
// the pipeline inflates. The logo's 360×360 path sits 32 px in from each edge,
// scaled to 960 px. Every later pass reads coverage from the red channel only.

const MASK_SIZE = 1024.0;
const MARGIN = 32.0;
const PATH_SIZE = 360.0;
const CURVE_STEPS = 24;

// The top half of the path: a "V" notch over a rounded bottom edge. The bottom
// half is its mirror image across y = 180, so the shader folds y and tests one.
// Points run in path order; the cubic from C0 to C3 closes the gap between
// the last two corners.
const CORNERS = array(
  vec2f(0.0, 48.8571),
  vec2f(0.0, 0.0),
  vec2f(107.143, 0.0),
  vec2f(180.0, 130.286),
  vec2f(252.857, 0.0),
  vec2f(360.0, 0.0),
  vec2f(360.0, 48.8571),
  vec2f(226.86, 156.0),
);
const C0 = vec2f(226.86, 156.0);
const C1 = vec2f(195.62, 181.143);
const C2 = vec2f(164.38, 181.143);
const C3 = vec2f(133.14, 156.0);

fn cubic(t: f32) -> vec2f {
  let u = 1.0 - t;
  return u * u * u * C0 + 3.0 * u * u * t * C1 + 3.0 * u * t * t * C2 + t * t * t * C3;
}

struct Edge { distance: f32, crossings: u32 }

// Distance from p to the segment a→b, and whether the segment crosses the ray
// from p toward +x (even-odd fill, the same rule a canvas uses for this path).
fn edge(p: vec2f, a: vec2f, b: vec2f, acc: Edge) -> Edge {
  let ab = b - a;
  let h = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  var out = acc;
  out.distance = min(acc.distance, length(p - a - ab * h));
  if ((a.y > p.y) != (b.y > p.y)) {
    let x = a.x + (p.y - a.y) / (b.y - a.y) * ab.x;
    if (x > p.x) { out.crossings += 1u; }
  }
  return out;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let scale = PATH_SIZE / (MASK_SIZE - 2.0 * MARGIN);
  let raw = (uv * MASK_SIZE - MARGIN) * scale;
  let p = vec2f(raw.x, min(raw.y, PATH_SIZE - raw.y));

  var acc = Edge(1e9, 0u);
  for (var i = 0; i < 7; i++) {
    acc = edge(p, CORNERS[i], CORNERS[i + 1], acc);
  }
  var previous = C0;
  for (var i = 1; i <= CURVE_STEPS; i++) {
    let next = cubic(f32(i) / f32(CURVE_STEPS));
    acc = edge(p, previous, next, acc);
    previous = next;
  }
  acc = edge(p, C3, CORNERS[0], acc);

  // Signed distance in mask pixels, then a one-pixel box filter for coverage.
  let inside = (acc.crossings & 1u) == 1u;
  let signedPx = select(acc.distance, -acc.distance, inside) / scale;
  let coverage = clamp(0.5 - signedPx, 0.0, 1.0);
  return vec4f(coverage, coverage, coverage, 1.0);
}
