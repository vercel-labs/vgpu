/** Longitude repeats at -X. Table rows start at the horizon. */
export fn adaptiveCloudLayerUv(dir: vec3f) -> vec2f {
  var longitude = 0.0;
  if (dot(dir.xz,dir.xz) > 0.0) { longitude = atan2(dir.z, dir.x); }
  return vec2f(0.5 + longitude / 6.28318531, asin(saturate(dir.y)) / 1.57079633);
}

export fn adaptiveCloudLayerReflect(table: texture_2d<f32>, samp: sampler, dir: vec3f) -> vec4f {
  return adaptiveCloudLayerTent(table, samp, adaptiveCloudLayerUv(dir));
}

/** Bilinear taps at half-texel offsets form a separable 1:2:1 tent at texel centres. */
export fn adaptiveCloudLayerTent(table: texture_2d<f32>, samp: sampler, uv: vec2f) -> vec4f {
  let d = 0.5 / vec2f(textureDimensions(table));
  let e = vec2f(d.x, -d.y);
  return 0.25 * (textureSampleLevel(table, samp, uv+d, 0.) + textureSampleLevel(table, samp, uv-d, 0.)
    + textureSampleLevel(table, samp, uv+e, 0.) + textureSampleLevel(table, samp, uv-e, 0.));
}

export fn adaptiveCloudLayerStep(density: f32, stepKm: f32) -> vec2f {
  let tau = 32.0 * density * stepKm;
  return vec2f(exp(-tau), 1.0 - exp(-2.0 * tau));
}

/** Broad indirect fill is independent of the direct beam's shadow. */
export fn adaptiveCloudLayerFill(height: f32) -> f32 {
  return mix(0.85, 1.65, saturate(height));
}
