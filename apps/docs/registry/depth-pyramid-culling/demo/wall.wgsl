@group(0) @binding(0) var<uniform> phase: f32;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  let uv = p.xy / 288.0;
  let x = uv.x + 0.05 * sin(phase * 0.4);
  let col = floor(x * 11.0);
  let roof = 0.32 + 0.4 * fract(col * (0.721 + col * 0.009));
  let crown = abs(fract(x*11.0)-0.5);
  let step = select(0.0,0.05,crown > 0.32);
  let tower = uv.y > roof + step || (crown < 0.05 && uv.y > roof - 0.08);
  let window = fract(uv.y*21.0) < 0.33 && crown < 0.34 && fract(x*44.0) < 0.48;
  return select(1.0,0.25,tower && !window);
}
