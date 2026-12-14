export const pcssDisc = array<vec2f, 32>(
  vec2f(0.0, 0.0),
  vec2f(-0.963271, -0.235662),
  vec2f(0.133669, -0.988703),
  vec2f(0.370695, 0.915662),
  vec2f(0.934962, -0.250773),
  vec2f(-0.678494, 0.595191),
  vec2f(-0.530528, -0.812671),
  vec2f(0.936667, 0.3315),
  vec2f(-0.195563, 0.972739),
  vec2f(0.402235, -0.362142),
  vec2f(0.421651, 0.299937),
  vec2f(-0.514728, 0.043738),
  vec2f(0.007168, -0.57059),
  vec2f(-0.023203, 0.477602),
  vec2f(0.741455, -0.631144),
  vec2f(-0.379174, -0.432162),
  vec2f(-0.842758, 0.269431),
  vec2f(0.718478, 0.673111),
  vec2f(-0.326447, 0.615106),
  vec2f(0.711771, 0.07876),
  vec2f(0.360757, -0.730547),
  vec2f(-0.695304, -0.526332),
  vec2f(0.264094, 0.578794),
  vec2f(-0.188377, -0.911581),
  vec2f(-0.250643, 0.270022),
  vec2f(-0.100093, -0.274564),
  vec2f(0.151717, 0.236852),
  vec2f(0.344378, -0.058764),
  vec2f(-0.54065, 0.316099),
  vec2f(0.661573, 0.421373),
  vec2f(-0.487996, 0.836869),
  vec2f(-0.682259, -0.231919),
);

export struct PcssOptions {
  near: f32,
  width: f32,
  lightRadius: f32,
  bias: f32,
}

// Half a step at the receiver (10 stored fraction bits for f16, 23 for f32).
// Slope is absolute axial depth change per texel; footprint is a radius in texels.
export fn pcssBias(receiver: f32, slope: f32, footprint: f32, minimum: f32, bits: u32) -> f32 {
  let exponent = max(select(-126, -14, bits == 10u), i32((bitcast<u32>(receiver) >> 23u) & 255u) - 127);
  let halfStep = exp2(f32(exponent - i32(bits) - 1));
  return max(minimum, halfStep) + abs(slope) * max(0.0, footprint);
}

// Fernando §3: with parallel planes the nearest allowed blocker gives the widest
// possible filter. Unlike perspective projection, the map span does not vary with z.
export fn pcssRadius(z: f32, blocker: f32, options: PcssOptions) -> f32 {
  if (blocker <= 0.0 || options.width <= 0.0) { return 0.0; }
  return max(z - blocker, 0.0) * max(options.lightRadius, 0.0) / (blocker * options.width);
}

export fn pcfShadow(map: texture_2d<f32>, s: sampler, uv: vec2f, z: f32, radiusUV: f32) -> f32 {
  return pcfShadowRotated(map, s, uv, z, radiusUV, vec2f(1.0, 0.0));
}

// axis = (cos(angle), sin(angle)).
export fn pcfShadowRotated(map: texture_2d<f32>, s: sampler, uv: vec2f, z: f32, radiusUV: f32, axis: vec2f) -> f32 {
  let rotation = mat2x2f(axis, vec2f(-axis.y, axis.x));
  if (any(uv != saturate(uv))) { return 1.0; }
  var lit = 0.0;
  for (var i = 0; i < 32; i++) {
    let p = uv + rotation * pcssDisc[i] * max(radiusUV, 0.0);
    lit += select(0.0, 1.0, z <= textureSampleLevel(map, s, p, 0.0).r);
  }
  return lit / 32.0;
}

export fn pcssShadow(map: texture_2d<f32>, s: sampler, uv: vec2f, receiver: f32, options: PcssOptions) -> f32 {
  return pcssShadowRotated(map, s, uv, receiver, options, vec2f(1.0, 0.0));
}

// axis = (cos(angle), sin(angle)).
export fn pcssShadowRotated(map: texture_2d<f32>, s: sampler, uv: vec2f, receiver: f32, options: PcssOptions, axis: vec2f) -> f32 {
  let rotation = mat2x2f(axis, vec2f(-axis.y, axis.x));
  if (any(uv != saturate(uv))) { return 1.0; }
  let z = receiver - select(0.0, pcssBias(receiver, 0.0, 0.0, options.bias, 10u), options.bias > 0.0);
  let search = pcssRadius(z, options.near, options);
  var sum = 0.0;
  var count = 0.0;
  for (var i = 0; i < 16; i++) {
    let depth = textureSampleLevel(map, s, uv + rotation * pcssDisc[i] * search, 0.0).r;
    if (depth < z) {
      sum += depth;
      count += 1.0;
    }
  }
  if (count == 0.0) { return 1.0; }
  return pcfShadowRotated(map, s, uv, z, pcssRadius(z, sum / count, options), axis);
}
