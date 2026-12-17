// Darkness 0 is blank paper. The missing weight below 1/6 belongs to paper.
export fn tonalArtMapWeights(tone: f32) -> array<f32, 6> {
  let x = 6.0 * clamp(tone, 0.0, 1.0);
  var weights: array<f32, 6>;
  for (var i = 0u; i < 6u; i++) {
    weights[i] = max(0.0, 1.0 - abs(x - f32(i + 1u)));
  }
  return weights;
}

// Sample ink (not brightness) from lightest to darkest. Return paper brightness.
export fn tonalArtMapBlend(weights: array<f32, 6>, ink: array<f32, 6>) -> f32 {
  var paper = 1.0;
  for (var i = 0u; i < 6u; i++) {
    paper -= weights[i] * ink[i];
  }
  return paper;
}
