@group(0) @binding(0) var rays: texture_2d<f32>;

struct Base { pitch: f32 }
@group(0) @binding(1) var emission: texture_2d<f32>;
@group(0) @binding(2) var occlusion: texture_2d<f32>;
@group(0) @binding(3) var<uniform> base: Base;

// Filtering and averaging commute. Do the eight reads once per probe, not per pixel.
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // Store premultiplied radiance and validity for one filtered lookup.
  // Even pitches place the probe exactly at a four-cell junction. A
  // neighbouring emitter can otherwise fill half its angular bins at t=0.
  let last = vec2i(textureDimensions(emission))-1;
  let p = min(vec2i(pos.xy * base.pitch), last);
  if (textureLoad(occlusion,p,0).r >= 0.5 || any(textureLoad(emission,p,0).rgb > vec3f(0.0))) {
    return vec4f(0.0);
  }
  if (base.pitch > 1.0) {
    for (var j = 1; j < 4; j++) {
      let q = max(vec2i(0), p-vec2i(j & 1, j >> 1));
      if (any(textureLoad(emission,q,0).rgb > vec3f(0.0))) { return vec4f(0.0); }
    }
  }
  let rows = i32(textureDimensions(rays).y) / 8;
  var rgb = vec3f(0.0);
  for (var i = 0; i < 8; i++) {
    rgb += textureLoad(rays, vec2i(pos.xy)+vec2i(0, i*rows), 0).rgb * 0.125;
  }
  return vec4f(rgb,1.0);
}
