// Gather order is lower left, lower right, upper right, upper left (+y down).
// Phase runs between texel centres. The returned moments are additive, so
// the caller can integrate a whole kernel before normalising the mean depth.
export fn depthFootprint(samples: vec4f, phase: vec2f, reference: f32, feather: f32) -> vec2f {
  let weights = vec4f(1.0-phase.x, phase.x, phase.x, 1.0-phase.x) *
                vec4f(phase.y, phase.y, 1.0-phase.y, 1.0-phase.y);
  var mask = select(vec4f(0), vec4f(1), samples < vec4f(reference));
  if (feather > 0.0) {
    mask = smoothstep(vec4f(0), vec4f(feather), vec4f(reference)-samples);
  }
  let covered = weights * mask;
  return vec2f(dot(covered, vec4f(1)), dot(covered, samples));
}

// Level zero, red channel. Addressing follows the provided sampler.
export fn depthFootprintGather(image: texture_2d<f32>, point: sampler, uv: vec2f, reference: f32, feather: f32) -> vec2f {
  let size = vec2f(textureDimensions(image));
  let t = uv * size - 0.5;
  let base = floor(t);
  // Gather halfway between centres. At the original UV the sampler can round
  // into the next cell while the full-precision phase still belongs to this one.
  let samples = textureGather(0, image, point, (base + 1.0) / size);
  return depthFootprint(samples, t - base, reference, feather);
}
