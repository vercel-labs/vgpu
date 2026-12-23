// The mirrored stag with its fire: rgb light, a how much of the sky still shows behind it.
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var fire: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = textureLoad(fire, vec2i(pos.xy), 0);
  let c = textureLoad(scene, vec2i(pos.xy), 0);
  let sky = f32(c.a > 50.0);
  return vec4f(g.rgb + g.a * c.rgb * (1.0 - sky), g.a * sky);
}
