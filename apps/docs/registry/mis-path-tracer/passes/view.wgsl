import { MisFilm, misFilm, misPicture } from "../film.wgsl";
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var<uniform> film: MisFilm;
@group(0) @binding(2) var between: sampler;
@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return misFilm(misPicture(picture,between,position.xy,film.size),position.xy,film);
}
