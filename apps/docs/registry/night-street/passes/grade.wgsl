@group(0) @binding(0) var src: texture_2d<f32>;
struct Grade { linear: u32 }
@group(0) @binding(1) var<uniform> grade: Grade;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let light = textureLoad(src,vec2i(p.xy),0).rgb;
  let q = p.xy / vec2f(textureDimensions(src)) - 0.5;
  let x = max(vec3f(0),light * (1.32 - dot(q,q)) - 0.002);
  let film = x / (x + 0.68);
  return vec4f(select(sqrt(film),film,grade.linear == 1u),1.0);
}
