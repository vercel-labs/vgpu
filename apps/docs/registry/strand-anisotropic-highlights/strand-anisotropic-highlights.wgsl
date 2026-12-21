// Unit root-to-tip tangent and perpendicular outward normal, in the same space.
export fn strandShiftTangent(tangent: vec3f, normal: vec3f, shift: f32) -> vec3f {
  return normalize(tangent + normal * shift);
}

// Half-vector approximation, not the original reflection cone. Exponent > 0.
export fn strandSpecular(tangent: vec3f, halfVector: vec3f, exponent: f32) -> f32 {
  let alignment = dot(tangent, halfVector);
  let fade = smoothstep(-1.0, 0.0, alignment);
  return fade * pow(sqrt(saturate(1.0 - alignment * alignment)), exponent);
}

export fn strandDiffuse(tangent: vec3f, toLight: vec3f) -> f32 {
  let cosine = dot(tangent, toLight);
  return sqrt(saturate(1.0 - cosine * cosine));
}
