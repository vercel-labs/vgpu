struct Comparison { size: vec2u, width: u32 }
@group(0) @binding(0) var<storage,read> light: array<vec4f>;
@group(0) @binding(1) var<storage,read> bsdf: array<vec4f>;
@group(0) @binding(2) var<storage,read> both: array<vec4f>;
@group(0) @binding(3) var<uniform> comparison: Comparison;

// Each glyph packs five 3-bit rows, top to bottom. Same 16-proposal budget in each column.
fn caption(column: u32, cell: vec2u) -> bool {
  let labels = array<u32,24>(0x7924u, 0x7497u, 0x3b63u, 0x5bedu, 0x2497u, 0x0u, 0x74b2u, 0x7be7u,
    0x6baeu, 0x72e7u, 0x6b6eu, 0x49a7u, 0x0u, 0x74b2u, 0x7be7u, 0x0u,
    0x6baeu, 0x7b6fu, 0x2497u, 0x5bedu, 0x0u, 0x7befu, 0x5d0u, 0x7befu);
  let glyph = labels[8u*column+cell.x/4u];
  let bit = 3u*cell.y + 2u - min(cell.x%4u,2u);
  return cell.x%4u < 3u && ((glyph >> bit) & 1u) == 1u;
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let width = comparison.width;
  let col = u32(pos.x)/width;
  let x = u32(pos.x)%width;
  let scale = max(1.,floor(f32(width)/77.));
  let label = (vec2f(f32(x)-.5*f32(width),pos.y-f32(comparison.size.y))/scale)+vec2f(15.5,10.);
  if (all(label>=vec2f(0.)) && all(label<vec2f(32.,5.))) {
    if (caption(col,vec2u(label))) { return vec4f(.92,.88,.75,1.); }
  }
  if (x < 2u || label.y >= -4.) { return vec4f(.028,.032,.038,1.); }
  let i = x + u32(pos.y)*width;
  var c = both[i].rgb;
  if (col == 0u) { c = light[i].rgb; }
  if (col == 1u) { c = bsdf[i].rgb; }
  let v = c/(1.+c);
  return vec4f(select(12.92*v,1.055*pow(v,vec3f(1./2.4))-.055,v>vec3f(.0031308)),1.);
}
