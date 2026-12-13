export fn octFold(p: vec2f) -> vec2f {
  let signs = select(vec2f(-1), vec2f(1), p >= vec2f(0));
  return signs * (1.0 - abs(p.yx));
}

export fn octEncode(n: vec3f) -> vec2f {
  let sum = dot(abs(n), vec3f(1));
  if (sum == 0.0) { return vec2f(0); }
  let p = n.xy / sum;
  return select(p, octFold(p), n.z < 0.0);
}

export fn octDecode(p: vec2f) -> vec3f {
  let xy = clamp(p, vec2f(-1), vec2f(1));
  let z = 1.0 - abs(xy.x) - abs(xy.y);
  return normalize(vec3f(select(xy, octFold(xy), z < 0.0), z));
}

// Squared chord distance avoids rounding almost parallel dot products to 1 at 12 bits.
export fn octEncodePrecise(n: vec3f, bits: u32) -> vec2f {
  let p = octEncode(n);
  let grid = select(127.0, 2047.0, bits == 12u);
  let low = floor(p * grid);
  let high = ceil(p * grid);
  if (all(n == vec3f(0))) { return p; }
  let unit = normalize(n);
  var best = p;
  var error = 5.0;
  for (var i = 0u; i < 4u; i++) {
    let pick = (vec2u(i) & vec2u(1u, 2u)) != vec2u(0u);
    let candidate = select(low, high, pick) / grid;
    let delta = unit - octDecode(candidate);
    let d = dot(delta, delta);
    if (d < error) {
      best = candidate;
      error = d;
    }
  }
  return best;
}

export fn octWrap(p: vec2f) -> vec2f {
  var q = clamp(p, vec2f(-3), vec2f(3));
  if (abs(q.x) > 1.0) { q = vec2f(2.0 * sign(q.x), 0) - q; }
  if (abs(q.y) > 1.0) { q = vec2f(0, 2.0 * sign(q.y)) - q; }
  return q;
}
