struct Base { pitch: f32 }
@group(0) @binding(0) var<uniform> base: Base;
@group(0) @binding(1) var meanLight: texture_2d<f32>;
@group(0) @binding(2) var linearClamp: sampler;
@group(0) @binding(3) var occlusion: texture_2d<f32>;
@group(0) @binding(4) var emission: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  if (textureLoad(occlusion,p,0).r >= 0.5) { return vec4f(0.0,0.0,0.0,1.0); }
  let source = textureLoad(emission,p,0).rgb;
  if (any(source > vec3f(0.0))) { return vec4f(source,1.0); }
  let size = vec2f(textureDimensions(meanLight));
  return textureSampleLevel(meanLight,linearClamp,pos.xy/(base.pitch*size),0.0);
}
