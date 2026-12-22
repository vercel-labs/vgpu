// Binary coverage, deliberately no smoothstep on the strands.
struct Loom { size: vec2f, jitter: vec2f }
@group(0) @binding(0) var<uniform> loom: Loom;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy + loom.jitter - loom.size * 0.5) / loom.size.y;
  var radiance = vec3f(0.003,0.005,0.022) * exp(-dot(p,p));
  for (var i = 0; i < 3; i++) {
    let k = f32(i);
    let phase = p.x * 4.2 + k * 2.1;
    let centre = 0.23 * sin(phase) - p.x * 0.12;
    let span = 0.17 + 0.14 * cos(phase * 1.8 + k);
    let t = (p.y - centre) / span;
    let gold = vec3f(1.0, 0.34, 0.065);
    let cyan = vec3f(0.015, 0.54, 1.0);
    let dye = mix(cyan, gold, smoothstep(-0.35,0.35,p.x + k * 0.21 - 0.24));
    let shine = pow(abs(cos(phase + t * 0.55)), 12.0);
    let light = mix(dye, vec3f(1.0,0.87,0.64), shine * 0.55) * (0.12 + shine * 0.8);
    radiance += light * 0.05 * exp(-abs(t));
    let thread = abs(fract(t * 22.0 + 0.5) - 0.5) * span / 22.0;
    if (abs(t) < 1.0 && thread < 0.00083) { radiance += light; }
  }
  return vec4f(saturate(radiance),1.0);
}
