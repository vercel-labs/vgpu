// Lay the gas over the scene.
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var focused: texture_2d<f32>;
@group(0) @binding(2) var gas: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<uniform> focus: f32;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(scene));
  let texel = 1.0 / vec2f(textureDimensions(gas));
  let uv = pos.xy / size;
  let here = textureLoad(scene, vec2i(pos.xy), 0);
  // Four taps between pixels average out the march's dither.
  var g = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let corner = vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0;
    g += 0.25 * textureSampleLevel(gas, samp, uv + 0.8 * corner * texel, 0.0);
  }
  var c = textureLoad(focused, vec2i(pos.xy), 0).rgb;
  // The lens gathers in blocks of two pixels. Far away, where all is soft, blend their corners.
  let soft = smoothstep(1.5, 2.4, here.a / focus);
  if (soft > 0.0) {
    var blend = vec3f(0.0);
    for (var i = 0; i < 4; i++) {
      let corner = vec2f(f32(i & 1), f32(i >> 1)) * 2.0 - 1.0;
      blend += 0.25 * textureSampleLevel(focused, samp, (pos.xy + 1.5 * corner) / size, 0.0).rgb;
    }
    c = mix(c, 0.35 * c + 0.65 * blend, soft);
  }
  // Beside a very bright ember the lens can overshoot below zero; keep the sharp picture there.
  if (any(c < vec3f(0.0))) { c = here.rgb; }
  return vec4f(g.rgb + g.a * c, 1.0);
}
