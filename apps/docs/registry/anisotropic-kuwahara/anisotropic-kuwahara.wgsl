// Kyprianidis, Kang & Döllner (2009), §3.1. RGB derivatives in image axes (y down).
export fn structureTensor(dx: vec3f, dy: vec3f) -> vec3f {
  return vec3f(dot(dx, dx), dot(dx, dy), dot(dy, dy));
}

// (E,F,G) -> (unit tangent x,y, anisotropy). Pick the longer of two
// equivalent eigenvectors to avoid cancellation near axis-aligned edges.
export fn structureTensorOrientation(tensor: vec3f) -> vec3f {
  let d = tensor.x - tensor.z;
  let crossTerm = 2.0 * tensor.y;
  let gap = length(vec2f(d, crossTerm));
  let trace = tensor.x + tensor.z;
  if (gap == 0.0 || trace <= 0.0) { return vec3f(1, 0, 0); }
  let tangent = select(vec2f(gap - d, -crossTerm), vec2f(-crossTerm, gap + d), d >= 0.0);
  return vec3f(normalize(tangent), min(gap / trace, 1.0));
}

// Eq. (2). The table holds square roots for precision in faint tails.
// q is in the unit disc. For eight sectors sample -q for the opposite four.
export fn kuwaharaSectorWeight(table: texture_2d<f32>, linearSampler: sampler, q: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(table));
  let uv = 0.5 + q * (0.5 - 0.5 / size);
  let roots = textureSampleLevel(table, linearSampler, uv, 0.0);
  return roots * roots;
}
