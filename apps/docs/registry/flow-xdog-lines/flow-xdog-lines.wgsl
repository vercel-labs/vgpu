// Winnemöller et al. (2012), Eq. 7. Keep the signed response until after flow smoothing.
export fn xdogSharpen(g1: f32, g2: f32, p: f32) -> f32 {
  return g1 + p * (g1 - g2);
}

// Eq. 5, with epsilon in the same units as the input luminance.
export fn xdogThreshold(value: f32, epsilon: f32, phi: f32) -> f32 {
  return 1.0 + tanh(phi * min(value - epsilon, 0.0));
}
