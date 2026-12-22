// Distance along the view, kept in the scene's alpha, on its own for the lens.
@group(0) @binding(0) var scene: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return vec4f(textureLoad(scene, vec2i(pos.xy), 0).a, 0.0, 0.0, 1.0);
}
