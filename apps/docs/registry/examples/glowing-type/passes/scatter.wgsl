@group(0) @binding(0) var light: texture_2d<f32>;
@group(0) @binding(1) var linear: sampler;

@group(0) @binding(2) var<uniform> axis: vec2f;

// Integrate across neighbouring light probes before the nonlinear fog
// response amplifies changes in ray visibility. Only the air sees this blur.
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // Two pixels per linear sample, downsampling only the filtered axis.
  let stepUV = axis * 2.0 / vec2f(textureDimensions(light));
  var sum = vec3f(0.0);
  for (var i = -6; i <= 6; i++) {
    let weight = f32(7-abs(i));
    sum += weight * textureSampleLevel(light,linear,uv+f32(i)*stepUV,0.0).rgb;
  }
  return vec4f(sum/49.0,1.0);
}
