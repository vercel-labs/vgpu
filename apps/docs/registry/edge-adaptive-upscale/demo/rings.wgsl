struct Rings { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> rings: Rings;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy - rings.size * 0.5) / rings.size.y;
  var col = vec3f(0.043,0.055,0.13);
  for (var i = 0; i < 9; i++) {
    let t = f32(i) / 8.0;
    let centre = vec2f(1.24*t-0.62,0.14*sin(t*6.28 + rings.time*0.4));
    let q = p-centre;
    let z = length(q*vec2f(1.0,0.62));
    let radius = 0.118 + 0.12*t;
    let d = z - radius;
    let light = 0.52 + 0.47*cos(atan2(q.y,q.x) + t*3.9 + vec3f(0.6,2.8,4.0));
    let band = fract(z*61.0);
    let cut = smoothstep(0.2,0.3,band)-smoothstep(0.76,0.86,band);
    let ink = (0.14 + 0.83*cut) * light + vec3f(0.1,0.03,0.07);
    col *= 1.0 - 0.7*exp(-max(0.0,d)*23.0);
    col = mix(col,ink,1.0-smoothstep(-0.001,0.001,d));
  }
  return vec4f(col,1.0);
}
