struct Scene { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> scene: Scene;

// A ribbed balloon tapers into its mouth. The two panels repeat the same valley.
fn balloon(q: vec2f, base: vec3f, fabric: vec3f) -> vec3f {
  let x = abs(q.x);
  let y = q.y;
  if (abs(x - (0.17 - 0.23 * (y - 1.17))) < 0.009 && y > 1.12 && y < 1.58) {
    return vec3f(0.04);
  }
  if (x < 0.16 && y > 1.54 && y < 1.78) {
    return vec3f(0.28, 0.12, 0.055) * (1.0 - q.x * 3.0);
  }
  if (y <= -1.0 || y > 1.32) { return base; }
  let width = select(sqrt(max(0.0, 1.0 - y*y)), 1.0 - 0.49*y*y, y > 0.0);
  if (x >= width) { return base; }
  let angle = asin(q.x / width);
  let rib = cos(angle * 12.0);
  let stripe = y + 0.10 * cos(angle) + 0.012 * rib;
  let band = abs(stripe - 0.18) < 0.12 || abs(stripe + 0.23) < 0.04;
  let cream = vec3f(1.0, 0.88, 0.64);
  let cloth = select(fabric, cream, (cos(6.0 * angle) > 0.0) != band);
  let shade = 0.75 + 0.24 * cos(angle + 1.0) - 0.13 * y + 0.035 * rib;
  return cloth * shade;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / scene.size;
  let aspect = 0.5 * scene.size.x / scene.size.y;
  let q = vec2f(fract(uv.x * 2.0) - 0.5, uv.y - 0.5);
  let p = q * vec2f(aspect, 1.0) / min(aspect, 1.0);
  var c = mix(vec3f(0.17, 0.56, 0.87), vec3f(1.0, 0.91, 0.68), uv.y);
  if (distance(p, vec2f(0.28, -0.26)) < 0.108) { c = vec3f(1.0, 0.94, 0.73); }
  for (var i = 0; i < 5; i++) {
    let layer = f32(i);
    let x = p.x + layer * 1.8;
    let ridge = 0.095 + 0.082 * layer + 0.064 * sin(7.0*x) + 0.022 * cos(19.0*x) + 0.006 * sin(49.0*x);
    if (p.y > ridge) {
      c = mix(vec3f(0.62, 0.74, 0.73), vec3f(0.015, 0.085, 0.12), layer / 4.0);
    }
  }
  let lift = 0.018 * sin(scene.time * 0.6);
  c = balloon((p - vec2f(0.265, -0.018 - lift)) / 0.093, c, vec3f(0.04, 0.38, 0.49));
  c = balloon((p - vec2f(-0.09, -0.142 + lift)) / 0.245, c, vec3f(0.94, 0.17, 0.055));
  return vec4f(c, 1);
}
