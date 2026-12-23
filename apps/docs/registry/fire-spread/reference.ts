/** The spread of fire over points in still gas, in doubles, from the equations in meta.ts. Neighbours by looking at all pairs. */
export interface SpreadRules { ignition: number; catchTime: number; coolTime: number; burnTime: number; variety: number; reach: number }
export interface SpreadPoint { heat: number; fuel: number; burning: number; own: number }
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function spreadReference(places: readonly (readonly number[])[], start: readonly SpreadPoint[], gas: (place: readonly number[]) => number, rules: SpreadRules, dt: number, steps: number): SpreadPoint[] {
  const near = places.map((p, i) => places.map((q, j) => [Math.hypot(...p.map((v, a) => v - q[a]!)), j] as const).filter(([, j]) => j !== i).sort((a, b) => a[0] - b[0]).slice(0, 8));
  let points = start.map((s) => ({ ...s }));
  for (let k = 0; k < steps; k++) {
    points = points.map((s, i) => {
      const touch = near[i]!.reduce((t, [d, j]) => Math.max(t, points[j]!.burning * Math.exp(-d / rules.reach)), s.burning);
      const around = Math.max(gas(places[i]!), 900 * touch);
      const heat = around + (s.heat - around) * Math.exp(-dt / (around > s.heat ? rules.catchTime : rules.coolTime));
      const burning = smooth(rules.ignition, rules.ignition + 120, heat) * smooth(0, 0.25, s.fuel);
      return { heat, burning, own: s.own, fuel: Math.max(0, s.fuel - (burning * dt) / (rules.burnTime * (1 + rules.variety * (s.own - 0.5)))) };
    });
  }
  return points;
}
