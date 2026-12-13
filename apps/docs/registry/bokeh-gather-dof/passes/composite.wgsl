@group(0) @binding(0) var packedLens: texture_2d<f32>;
@group(0) @binding(1) var foreground: texture_2d<f32>;
@group(0) @binding(2) var background: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let src = textureLoad(packedLens, vec2i(p.xy), 0);
  let uv = p.xy / (2.0 * vec2f(textureDimensions(foreground)));
  let front = textureSampleLevel(foreground, samp, uv, 0.0);
  let back = textureSampleLevel(background, samp, uv, 0.0);
  // Estimate what a defocused near pixel hid from its immediate neighbours.
  var base = mix(src.rgb, back.rgb / max(back.a, 0.000001), smoothstep(0.5, 2.0, src.a));
  if (src.a < -0.5) {
    var behind = vec4f(0.0);
    for (var i = 0; i < 8; i++) {
      let angle = f32(i) * 0.78539816;
      let coord = vec2i(p.xy - src.a * vec2f(cos(angle), sin(angle)));
      let tap = textureLoad(packedLens, clamp(coord, vec2i(0), vec2i(textureDimensions(packedLens))-1), 0);
      if (tap.a >= -0.5) { behind += vec4f(tap.rgb, 1.0); }
    }
    let under = select(front.rgb / max(front.a, 0.000001), behind.rgb / max(behind.a,1.0), behind.a > 0.0);
    let hidden = select(under, back.rgb / max(back.a, 0.000001), back.a > 0.05);
    base = mix(base, hidden, smoothstep(0.5, 2.0, -src.a));
  }
  return vec4f(base * (1.0 - front.a) + front.rgb, 1.0);
}
