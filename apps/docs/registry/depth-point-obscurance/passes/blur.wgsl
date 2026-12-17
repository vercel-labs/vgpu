import { depthPointObscuranceWeight } from "../depth-point-obscurance.wgsl";
struct Filter { axis: vec2i, edge: f32 }
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> settings: Filter;

// Five taps weighted 1 2 2 2 1: a four-pixel box centred on the pixel. Run along x then y, it averages
// the sixteen tap rotations of a 4 x 4 block wherever depth is smooth.
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec2f {
  let p = vec2i(pixel.xy);
  let last = vec2i(textureDimensions(image)) - 1;
  let centre = textureLoad(image, p, 0).rg;
  if (centre.y == 0.0) { return vec2f(1, 0); }
  var total = vec2f(0.0);
  for (var i = -2; i <= 2; i++) {
    let sample = textureLoad(image, clamp(p + i * settings.axis, vec2i(0), last), 0).rg;
    if (sample.y == 0.0) { continue; }
    let base = select(2.0, 1.0, abs(i) == 2);
    total += vec2f(sample.x, 1.0) * base * depthPointObscuranceWeight(sample.y - centre.y, settings.edge);
  }
  return vec2f(total.x / total.y, centre.y);
}
