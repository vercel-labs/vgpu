// A stack of hard-cut paper discs. Every coloured edge has binary coverage.
struct Paper { size: vec2f, angle: f32 }
@group(0) @binding(0) var<uniform> paper: Paper;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy - paper.size * 0.5) / paper.size.y;
  var colour = vec3f(0.059,0.046,0.15);
  for (var i = 0; i < 48; i++) {
    let t = f32(i) / 48.0;
    let phase = 6.28 * t + paper.angle;
    let q = p - vec2f(0.31 * cos(phase),0.215 * sin(phase));
    let r = length(q);
    let radius = 0.265 + 0.07 * cos(phase * 3.0);
    let ink = 0.54 + 0.45 * cos(phase + vec3f(0.1,2.1,3.6));
    if (r < radius) {
      colour = ink * (0.42 + 0.58 * r / radius);
      if (r > radius - 0.002) { colour = vec3f(1.0,0.89,0.7); }
    } else {
      colour *= 1.0 - 0.45 * exp(-80.0 * (r - radius));
    }
  }
  return vec4f(colour,1.0);
}
