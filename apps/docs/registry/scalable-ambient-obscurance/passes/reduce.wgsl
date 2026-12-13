@group(0) @binding(0) var source: texture_2d<f32>;

// Rotated grid (Table 1) preserves real depths at silhouettes.
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  let cell = vec2u(p.xy);
  let child = 2u * cell + (vec2u(1) - (cell.yx & vec2u(1)));
  return textureLoad(source, min(child, textureDimensions(source) - 1u), 0).r;
}
