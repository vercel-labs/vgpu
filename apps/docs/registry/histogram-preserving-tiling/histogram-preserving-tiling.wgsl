import { pcgHash2d } from "../pcg-hash/pcg-hash.wgsl";

export fn tilingPatch(tex: texture_2d<f32>, s: sampler, uv: vec2f, vertex: vec2i) -> f32 {
  let size = textureDimensions(tex, 0);
  let offset = pcgHash2d(bitcast<vec2u>(vertex)) % size;
  return textureSampleLevel(tex, s, fract(uv) + vec2f(offset) / vec2f(size), 0.0).r;
}

export struct TilingTriangle { samples: vec3f, weights: vec3f }

export fn tilingTriangle(gaussian: texture_2d<f32>, repeatLinear: sampler, uv: vec2f, scale: f32) -> TilingTriangle {
  // Inverse of the basis (1,0), (1/2,sqrt(3)/2). Opposite corners share the two edge samples.
  let lattice = scale * vec2f(uv.x - uv.y * 0.57735026919, uv.y * 1.15470053838);
  let cell = vec2i(floor(lattice));
  let p = fract(lattice);
  let distance = 1.0 - p.x - p.y;
  let upper = distance < 0.0;
  let w = vec3f(abs(distance), select(p, 1.0 - p.yx, upper));
  let g = vec3f(
    tilingPatch(gaussian, repeatLinear, uv, cell + select(vec2i(0), vec2i(1), upper)),
    tilingPatch(gaussian, repeatLinear, uv, cell + vec2i(1, 0)),
    tilingPatch(gaussian, repeatLinear, uv, cell + vec2i(0, 1))
  );
  return TilingTriangle(g, w);
}

export fn tilingSampleScaled(gaussian: texture_2d<f32>, inverse: texture_2d<f32>, repeatLinear: sampler, uv: vec2f, scale: f32) -> f32 {
  let triangle = tilingTriangle(gaussian, repeatLinear, uv, scale);
  let w = triangle.weights;
  let rank = 0.5 + dot(w, triangle.samples - 0.5) / length(w);
  // Stay between the endpoint centres so the repeating sampler never wraps the table.
  let lookup = (saturate(rank) * 255.0 + 0.5) / 256.0;
  return textureSampleLevel(inverse, repeatLinear, vec2f(lookup, 0.5), 0.0).r;
}

export fn tilingSample(gaussian: texture_2d<f32>, inverse: texture_2d<f32>, repeatLinear: sampler, uv: vec2f) -> f32 {
  return tilingSampleScaled(gaussian, inverse, repeatLinear, uv, 2.0);
}
