// Layers are numbered 1..count above an opaque base. normal includes coat length.
export fn shellOffset(position: vec3f, normal: vec3f, layer: u32, count: u32) -> vec3f {
  return position + normal * (f32(layer) / f32(count));
}

// Bake slice zero is at 1/depth, not at the base. Align to texel centres.
export fn shellCoverage(volume: texture_3d<f32>, linearSampler: sampler, uv: vec2f, layer: u32, count: u32) -> f32 {
  let z = f32(layer) / f32(count) - 0.5 / f32(textureDimensions(volume).z);
  return textureSampleLevel(volume, linearSampler, vec3f(uv,z), 0.0).r;
}
