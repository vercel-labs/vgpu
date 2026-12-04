// Earth's spin axis as a screen-space line, as thin as the latitude guides at any zoom.

struct AxisUniforms {
  viewProjection: mat4x4f,
  model: mat4x4f,
  color: vec4f,
  // Render target size in pixels.
  viewport: vec2f,
  // Half the line width in pixels.
  halfWidth: f32,
  // Distance from the centre to each end, in planet radii.
  halfLength: f32,
};

@group(0) @binding(0) var<uniform> axis: AxisUniforms;

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  // A four-vertex strip: two corners at the south end, two at the north.
  let north = f32(index / 2u);
  let side = f32(index % 2u) * 2.0 - 1.0;
  let south = axis.viewProjection * axis.model * vec4f(0.0, -axis.halfLength, 0.0, 1.0);
  let top = axis.viewProjection * axis.model * vec4f(0.0, axis.halfLength, 0.0, 1.0);
  let clip = mix(south, top, north);
  // Offset sideways in pixels, square to the line's on-screen direction.
  let delta = (top.xy / top.w - south.xy / south.w) * axis.viewport;
  // Seen end-on the line has no direction, so fall back to any side.
  let direction = select(vec2f(1.0, 0.0), normalize(delta), length(delta) > 1e-4);
  let offset = vec2f(-direction.y, direction.x) * axis.halfWidth * 2.0 / axis.viewport;
  return vec4f(clip.xy + offset * side * clip.w, clip.zw);
}

@fragment
fn fs_main() -> @location(0) vec4f {
  return axis.color;
}
