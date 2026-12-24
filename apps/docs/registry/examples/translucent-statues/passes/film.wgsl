struct Film { size: vec2u, exposure: f32, split: u32 }
@group(0) @binding(0) var<storage, read> mean: array<vec4f>;
@group(0) @binding(1) var live: texture_2d<f32>;
@group(0) @binding(2) var<uniform> film: Film;
@fragment fn fs_main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2u(at.xy);
  var c: vec3f;
  if (p.x < film.split) { c = mean[p.x + p.y * film.size.x].rgb; } else { c = textureLoad(live, p, 0).rgb; }
  c *= film.exposure;
  // A soft shoulder; the rest of the range stays photographic and neutral.
  c = c * (1.0 + c / 9.0) / (1.0 + c);
  // A thin line between the two pictures.
  if (p.x == film.split && film.split > 0u && film.split < film.size.x) { c = vec3f(0.6); }
  let s = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308));
  let grain = fract(52.9829189 * fract(dot(floor(at.xy), vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(s + grain / 255.0, 1.0);
}
