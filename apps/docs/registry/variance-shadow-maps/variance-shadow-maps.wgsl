export fn varianceShadowEncode(z: f32) -> vec2f {
  return vec2f(z, z*z);
}

// Upper bound on visibility; the remap is an artistic control, not part of the bound.
export fn varianceShadow(moments: vec2f, receiver: f32, floorVariance: f32, bleed: f32) -> f32 {
  if (receiver <= moments.x) { return 1.0; }
  let variance = max(floorVariance, moments.y - moments.x * moments.x);
  let delta = receiver - moments.x;
  let p = variance / (variance + delta * delta);
  return saturate((p - bleed) / (1.0 - bleed));
}

// Four loads keep the two moments in full precision without a filtering feature.
export fn varianceShadowSample(image: texture_2d<f32>, uv: vec2f) -> vec2f {
  let size = textureDimensions(image);
  let pos = saturate(uv)*vec2f(size)-0.5;
  let i = vec2i(floor(pos));
  let a = max(i,vec2i(0));
  let b = min(i+1,vec2i(size)-1);
  let t = fract(pos);
  let top = mix(textureLoad(image,a,0).rg,textureLoad(image,vec2i(b.x,a.y),0).rg,t.x);
  let bottom = mix(textureLoad(image,vec2i(a.x,b.y),0).rg,textureLoad(image,b,0).rg,t.x);
  return mix(top,bottom,t.y);
}
