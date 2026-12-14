export fn wettingHistoryStep(previous: vec2f, height: f32, rates: vec2f, deltaSeconds: f32) -> vec2f {
  return max(vec2f(height), previous - rates * deltaSeconds);
}

export fn wettingHistoryCoverage(marks: vec2f, elevation: f32, width: f32) -> vec2f {
  return smoothstep(vec2f(elevation - width), vec2f(elevation + width), marks);
}

// Truncate 13 mantissa bits before half-float storage. BA preserve what RG lost.
export fn wettingHistoryPack(marks: vec2f) -> vec4f {
  let high = bitcast<vec2f>(bitcast<vec2u>(marks) & vec2u(0xffffe000u));
  return vec4f(high, marks - high);
}

export fn wettingHistoryUnpack(texel: vec4f) -> vec2f {
  return texel.rg + texel.ba;
}
