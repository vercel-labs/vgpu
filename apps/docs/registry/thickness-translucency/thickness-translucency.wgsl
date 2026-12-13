// Barré-Brisebois and Bouchard, GDC 2011. Directions point away from the surface.
export struct ThicknessTranslucencyParams {
  distortion: f32,
  power: f32,
  scale: f32,
  ambient: f32,
}

// A bright mask means a thin surface. Do not normalise the distorted light vector.
export fn thicknessTranslucency(normal: vec3f, toLight: vec3f, toEye: vec3f, thickness: f32, params: ThicknessTranslucencyParams) -> f32 {
  let shifted = toLight + normal * params.distortion;
  let through = pow(saturate(dot(-toEye, shifted)), params.power);
  return thickness * (params.ambient + through * params.scale);
}
