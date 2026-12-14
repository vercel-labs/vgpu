struct View { size: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var repeatLinear: sampler;
@group(0) @binding(2) var field0: texture_2d<f32>;
@group(0) @binding(3) var field1: texture_2d<f32>;
@group(0) @binding(4) var field2: texture_2d<f32>;
@group(0) @binding(5) var field3: texture_2d<f32>;
@group(0) @binding(6) var field4: texture_2d<f32>;
@group(0) @binding(7) var field5: texture_2d<f32>;

fn heightMap(field: texture_2d<f32>, p: vec2f) -> vec3f {
  let h = textureSampleLevel(field, repeatLinear, p, 0).y;
  let x = textureSampleLevel(field, repeatLinear, p, 0, vec2i(1, 0)).y;
  let y = textureSampleLevel(field, repeatLinear, p, 0, vec2i(0, 1)).y;
  let slope = 3.4 * (h - x + 0.65 * (h - y));
  let t = 0.5 + 0.5 * tanh(0.54 * h + slope);
  let water = mix(vec3f(0.018, 0.074, 0.155), vec3f(0.09, 0.44, 0.51), t);
  return mix(water, vec3f(0.9, 0.97, 0.96), t * t * t);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let panel = frag.xy / view.size * vec2f(3, 2);
  let p = fract(panel);
  if (any(min(p, 1.0 - p) < vec2f(0.002))) { return vec4f(0.02, 0.04, 0.09, 1); }
  let uv = (p - 0.5) * vec2f(0.76, 0.64) + 0.5;
  switch (u32(panel.x) + 3u * u32(panel.y)) {
    case 0u: { return vec4f(heightMap(field0, uv), 1); }
    case 1u: { return vec4f(heightMap(field1, uv), 1); }
    case 2u: { return vec4f(heightMap(field2, uv), 1); }
    case 3u: { return vec4f(heightMap(field3, uv), 1); }
    case 4u: { return vec4f(heightMap(field4, uv), 1); }
    default: { return vec4f(heightMap(field5, uv), 1); }
  }
}
