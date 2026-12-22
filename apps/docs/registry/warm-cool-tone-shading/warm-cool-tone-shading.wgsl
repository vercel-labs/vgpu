export struct WarmCoolToneParams {
  b: f32,
  y: f32,
  alpha: f32,
  beta: f32,
}

/// Signed dot of unit outward normal and direction to light, in [-1, 1].
/// Gooch et al. §4.4 puts warm at +1, reversing the weights printed in Eq. 2.
export fn warmCoolTone(nDotL: f32, baseColor: vec3f, params: WarmCoolToneParams) -> vec3f {
  let cool = vec3f(0, 0, params.b) + params.alpha * baseColor;
  let warm = vec3f(params.y, params.y, 0) + params.beta * baseColor;
  return mix(cool, warm, (1.0 + nDotL) * 0.5);
}
