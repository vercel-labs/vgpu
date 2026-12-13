@group(0) @binding(0) var rays: texture_2d<f32>;

// Filtering and averaging commute. Do the eight reads once per probe, not per pixel.
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let rows = i32(textureDimensions(rays).y) / 8;
  var rgb = vec3f(0.0);
  for (var i = 0; i < 8; i++) {
    rgb += textureLoad(rays, vec2i(pos.xy)+vec2i(0, i*rows), 0).rgb * 0.125;
  }
  return vec4f(rgb,1.0);
}
