import { MisFilm, misFilm, misPicture } from "../film.wgsl";
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var<uniform> film: MisFilm;
// A smaller copy of the picture, before and after its lights spill over.
@group(0) @binding(2) var plain: texture_2d<f32>;
@group(0) @binding(3) var glowing: texture_2d<f32>;
@group(0) @binding(4) var between: sampler;
@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  // A glow is soft, so work it out small and add only what it brightened to the fine
  // picture. What it takes from a lamp must not darken the pixels beside it.
  let uv = position.xy/vec2f(film.size);
  let change = textureSampleLevel(glowing,between,uv,0.).rgb-textureSampleLevel(plain,between,uv,0.).rgb;
  return misFilm(misPicture(picture,between,position.xy,film.size)+max(change,vec3f(0.)),position.xy,film);
}
