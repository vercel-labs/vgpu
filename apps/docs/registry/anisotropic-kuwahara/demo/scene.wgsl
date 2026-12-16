// A noisy sunset: crisp silhouettes across the split, fine ripples below them.
struct Scene { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> scene: Scene;

fn grain(p: vec2u) -> f32 {
  var v = p.x * 7331u + p.y * 915791u;
  v = (v ^ (v >> 16u)) * 2221713035u;
  return f32(v ^ (v >> 15u)) / 4294967296.0;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / scene.size;
  let x = (uv.x - 0.5) * scene.size.x / scene.size.y;
  let water = max(uv.y - 0.62, 0.0);
  let ripple = sin(540.0 * water + 3.0 * sin(37.0 * x + 80.0 * water) + scene.time);
  let y = uv.y - 2.0 * water + water * 0.065 * ripple;
  let noise = grain(vec2u(pos.xy));
  let distanceToSun = length(vec2f(x, y - 0.31));
  var color = mix(vec3f(0.06, 0.16, 0.39), vec3f(1, 0.27, 0.08), smoothstep(0.0, 0.57, y));
  color += vec3f(0.92, 0.36, 0.07) * exp(-5.0 * distanceToSun);
  if (distanceToSun < 0.115) { color = vec3f(1.0, 0.91, 0.49); }
  for (var i = 0; i < 4; i++) {
    let layer = f32(i);
    let u = x + layer * 2.1;
    let ridge = 0.43 + 0.057 * layer - 0.17 * abs(x) + 0.065 * cos(11.0 * u)
      + 0.022 * sin(35.0 * u) + 0.009 * cos(87.0 * u) + 0.006 * sin(221.0 * u);
    if (y > ridge) {
      color = mix(vec3f(0.36, 0.085, 0.13), vec3f(0.006, 0.019, 0.053), sqrt(layer / 3.0));
    }
  }
  if (water > 0.0) {
    color = mix(color, vec3f(0.01, 0.12, 0.17), 0.4 + 0.15 * ripple);
    let reflection = exp(-abs(x) * 13.0) * smoothstep(-0.45, 1.0, ripple + 0.22 * noise);
    color += vec3f(1, 0.41, 0.09) * reflection;
  }
  return vec4f(saturate(color * (0.64 + 0.72 * noise)), 1);
}
