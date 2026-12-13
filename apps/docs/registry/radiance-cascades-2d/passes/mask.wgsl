@group(0) @binding(0) var emission: texture_2d<f32>;
@group(0) @binding(1) var occlusion: texture_2d<f32>;
struct Pool { scale: i32 }
@group(0) @binding(2) var<uniform> pool: Pool;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let corner = vec2i(pos.xy)*pool.scale;
  let size = vec2i(textureDimensions(emission));
  for (var y = 0; y < pool.scale; y++) {
    for (var x = 0; x < pool.scale; x++) {
      let p = min(corner + vec2i(x,y),size-1);
      if (any(textureLoad(emission,p,0).rgb > vec3f(0.0)) || textureLoad(occlusion,p,0).r >= 0.5) {
        return vec4f(1.0);
      }
    }
  }
  return vec4f(0.0);
}
