// Smooth shoulder for highlights, in display-linear space.
export fn galleryFilm(c: vec3f) -> vec3f {
  return saturate((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14));
}
