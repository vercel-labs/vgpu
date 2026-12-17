export function xdogSharpen(g1: number, g2: number, p: number) {
  return (1 + p) * g1 - p * g2;
}

export function xdogThreshold(value: number, epsilon: number, phi: number) {
  return value >= epsilon ? 1 : 1 + Math.tanh(phi * (value - epsilon));
}
