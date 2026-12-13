export struct TmaParams {
  windSpeed: f32, fetch: f32, depth: f32, direction: f32, swell: f32, patchSize: f32, seed: u32,
}

export fn tmaPeak(p: TmaParams) -> f32 {
  return 22.0 * pow(9.81 * 9.81 / (p.windSpeed * p.fetch), 1.0 / 3.0);
}

// Q(s) = Gamma(s+1)/(2 sqrt(pi) Gamma(s+1/2)). Shift the ratio to x>=4
// by recurrence, then apply Stirling's expansion in inverse powers of x.
export fn tmaNormalisation(s: f32) -> f32 {
  var x = s;
  var factor = 1.0;
  for (var i = 0; i < 4 && x < 4.0; i++) {
    factor *= (x + 0.5) / (x + 1.0);
    x += 1.0;
  }
  let t = 1.0 / x;
  let correction = t * (0.125 + t * t * (-1.0 / 192.0 + t * t / 640.0));
  return factor * sqrt(x / 12.5663706144) * exp(correction);
}

export fn tmaDirectionalSpreading(omega: f32, theta: f32, params: TmaParams) -> f32 {
  if (omega <= 0.0) { return 0.0; }
  let peak = tmaPeak(params);
  let ratio = omega / peak;
  let base = 11.5 * pow(peak * params.windSpeed / 9.81, -2.5);
  let swell = 16.0 * tanh(peak / omega) * params.swell * params.swell;
  let s = base * pow(ratio, select(-2.5, 5.0, ratio <= 1.0)) + swell;
  let c = abs(cos(0.5 * (theta - params.direction)));
  return tmaNormalisation(s) * pow(max(c, 1e-20), 2.0 * s);
}

export fn tmaSpectrum(k: vec2f, params: TmaParams) -> f32 {
  let magnitude = length(k);
  if (magnitude == 0.0) { return 0.0; }
  let kh = magnitude * params.depth;
  // At kh >= 10 the f32 limit is one. Avoid large-argument error in the derivative.
  let th = min(1.0, tanh(min(kh, 10.0)));
  let w = sqrt(9.81 * magnitude * th);
  let peak = tmaPeak(params);
  // Beyond this point the peak tail is already below exp(-320).
  if (w < 0.25 * peak) { return 0.0; }
  let sigma = select(0.09, 0.07, w <= peak);
  let delta = (w - peak) / (sigma * peak);
  let alpha = 0.076 * pow(params.windSpeed * params.windSpeed / (9.81 * params.fetch), 0.22);
  let enhancement = pow(3.3, exp(-0.5 * delta * delta));
  let j = alpha * 9.81 * 9.81 * exp(-1.25 * pow(peak / w, 4.0)) * enhancement / pow(w, 5.0);
  let x = min(2.0, w * sqrt(params.depth / 9.81));
  let phi = select(1.0 - 0.5 * (2.0 - x) * (2.0 - x), 0.5 * x * x, x <= 1.0);
  let group = 9.81 * (th + kh * (1.0 - th * th)) / (2.0 * w);
  let spreading = tmaDirectionalSpreading(w, atan2(k.y, k.x), params);
  return j * phi * spreading * group / magnitude;
}
