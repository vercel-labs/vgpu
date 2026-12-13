// The view of `improved-perlin-noise` (page and card): the item's raw output in three panels, the
// third coordinate moving with time.
//   left    perlinNoise3 as grey (value -1 black, +1 white), 6 cells across the panel height
//   middle  perlinNoise3Gradient: the gradient as a normal map (normalize(-dx, dy, 2) to RGB, y flipped for the picture)
//   right   perlinFbm3, 6 octaves, lacunarity 2, gain 0.5, as grey
import { perlinFbm3, perlinNoise3, perlinNoise3Gradient } from "../improved-perlin-noise.wgsl";

struct View { size: vec2f, time: f32, _pad: f32 }

@group(0) @binding(0) var<uniform> view: View;

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let width = view.size.x / 3.0;
  let panel = min(u32(frag.x / width), 2u);
  let local = vec2f(frag.x - f32(panel) * width, frag.y);
  let scale = 6.0 / view.size.y;
  let p = vec3f(local * scale + vec2f(17.3, 4.1) * f32(panel), view.time * 0.25);
  var colour: vec3f;
  if (panel == 0u) {
    colour = vec3f(0.5 + 0.5 * perlinNoise3(p, 0u));
  } else if (panel == 1u) {
    let g = perlinNoise3Gradient(p, 0u);
    // The y of the picture grows downwards: flip it so a bump is lit from above.
    colour = normalize(vec3f(-g.x, g.y, 2.0)) * 0.5 + 0.5;
  } else {
    colour = vec3f(0.5 + 0.75 * perlinFbm3(p * 0.6, 0u, 6u, 2.0, 0.5));
  }
  // Display values to linear for the sRGB present.
  colour = pow(saturate(colour), vec3f(2.2));
  let seam = abs(frag.x - round(frag.x / width) * width);
  colour = colour * smoothstep(1.0, 2.5, seam);
  return vec4f(colour, 1.0);
}
