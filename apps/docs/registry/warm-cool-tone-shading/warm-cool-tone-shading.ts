export interface WarmCoolToneParams {
  b: number;
  y: number;
  alpha: number;
  beta: number;
}

/** Defaults from Gooch et al., Figure 8. */
export function warmCoolToneParams(overrides: Partial<WarmCoolToneParams> = {}): WarmCoolToneParams {
  return { b: 0.55, y: 0.3, alpha: 0.25, beta: 0.5, ...overrides };
}

/** Signed N·L in [-1, 1], with L pointing toward the light. Returns unclipped RGB. */
export function warmCoolToneCpu(
  nDotL: number,
  baseColor: readonly [number, number, number],
  params = warmCoolToneParams(),
): [number, number, number] {
  const t = (1 + nDotL) / 2;
  const tint = (1 - t) * params.alpha + t * params.beta;
  return [
    baseColor[0] * tint + t * params.y,
    baseColor[1] * tint + t * params.y,
    baseColor[2] * tint + (1 - t) * params.b,
  ];
}
