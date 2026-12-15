@group(0) @binding(0) var<uniform> size: vec2f;
@group(0) @binding(1) var<storage, read> unsorted: array<vec2u>;
@group(0) @binding(2) var<storage, read> ordered: array<vec2u>;

// Display colours in bytes for the unorm canvas and card.
const palette = array<vec3f, 8>(
  vec3f(112, 100, 243), vec3f(88, 146, 255), vec3f(69, 203, 245), vec3f(69, 229, 200),
  vec3f(162, 237, 141), vec3f(247, 219, 112), vec3f(255, 157, 88), vec3f(255, 103, 116)
);

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = pixel.xy / size;
  let column = (uv.x - 0.05) * 64.0 / 0.9;
  let y = 0.9 - fract(2.0 * uv.y);
  var colour = vec3f(11, 14, 23);
  if (column >= 0.0 && column < 64.0 && abs(fract(column) - 0.5) < 0.41 && y >= 0.0 && y < 0.8) {
    let i = u32(column);
    let record = select(unsorted[i], ordered[i], uv.y > 0.5);
    let height = 0.06 + 0.74 * f32(record.x) / 63.0;
    colour = select(vec3f(21, 26, 39), palette[record.y], y < height);
  }
  return vec4f(colour / 255.0, 1.0);
}
