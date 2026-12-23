struct Copy { size: vec2f }
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var between: sampler;
@group(0) @binding(2) var<uniform> copy: Copy;
@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(picture,between,position.xy/copy.size,0.).rgb,1.);
}
