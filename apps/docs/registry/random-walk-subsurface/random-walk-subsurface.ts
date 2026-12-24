type RGB = readonly [number, number, number];

export interface SubsurfaceLook {
  /** The colour a thick, evenly lit block shows, 0 to 1 per channel. */
  colour: RGB;
  /** The mean distance light travels between two bounces, in scene units, per channel. */
  radius: RGB;
  /** Where a bounce sends light: 0 every way, towards 1 onwards, towards -1 back. -0.95 to 0.95, 0 by default. */
  anisotropy?: number;
}
/** The `SubsurfaceMedium` struct of `random-walk-subsurface.wgsl`. */
export interface SubsurfaceMedium {
  extinction: [number, number, number];
  anisotropy: number;
  albedo: [number, number, number];
}

function check(ok: boolean, field: string) {
  if (!ok) throw new RangeError(`random-walk-subsurface: invalid ${field}`);
}

// Gauss-Legendre nodes and weights on 0..1.
const NODES = 24;
const rule = (() => {
  const nodes: [number, number][] = [];
  for (let i = 0; i < NODES; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (NODES + 0.5));
    let slope = 0;
    for (let k = 0; k < 12; k++) {
      let [p, q] = [1, 0];
      for (let j = 1; j <= NODES; j++) [p, q] = [((2 * j - 1) * z * p - (j - 1) * q) / j, p];
      slope = (NODES * (z * p - q)) / (z * z - 1);
      z -= p / slope;
    }
    nodes.push([(1 + z) / 2, 1 / ((1 - z * z) * slope * slope)]);
  }
  return nodes;
})();

/**
 * The share of evenly diffuse light that a thick block sends back when each bounce keeps `albedo` of it.
 * Exact for isotropic scattering: Chandrasekhar's H function (Radiative Transfer, 1950, chapter V).
 */
export function subsurfaceReflectance(albedo: number) {
  check(albedo >= 0 && albedo <= 1, 'albedo');
  const lost = Math.sqrt(1 - albedo);
  let h = rule.map(() => 1);
  for (let k = 0; k < 500; k++) {
    // 1 / H(μ) = √(1-α) + (α/2) ∫ ν H(ν) / (μ + ν) dν, averaged with the last guess so it settles.
    const next = rule.map(
      ([m], i) =>
        (h[i]! + 1 / (lost + (albedo / 2) * rule.reduce((s, [n, w], j) => s + (w * n * h[j]!) / (m + n), 0))) / 2
    );
    const change = Math.max(...next.map((x, i) => Math.abs(x - h[i]!)));
    h = next;
    if (change < 1e-10) break;
  }
  return 1 - 2 * lost * rule.reduce((s, [m, w], i) => s + w * m * h[i]!, 0);
}

/**
 * The medium that shows the colour you ask for: `subsurfaceReflectance` inverted, per channel. Exact for
 * `anisotropy` 0. Otherwise the similarity relation (Wyman, Patterson, Wilson, 1989) keeps the colour close:
 * a bounce that mostly goes on counts as less of a bounce, so each one has to lose less light.
 */
export function subsurfaceMedium({ colour, radius, anisotropy: g = 0 }: SubsurfaceLook): SubsurfaceMedium {
  for (const [name, v] of Object.entries({ colour, radius }))
    check(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), name);
  check(
    colour.every((a) => a >= 0 && a <= 0.99),
    'colour'
  );
  check(
    radius.every((d) => d > 0),
    'radius'
  );
  const albedo = colour.map((target) => {
    // Bisect over √(1-α), in which the reflectance is close to a straight line near white.
    let [low, high] = [0, 1];
    for (let k = 0; k < 24; k++) {
      const middle = (low + high) / 2;
      if (subsurfaceReflectance(1 - middle * middle) > target) low = middle;
      else high = middle;
    }
    const even = 1 - high * high;
    return even / (1 - g + g * even);
  });
  return {
    anisotropy: g,
    albedo: albedo as [number, number, number],
    extinction: radius.map((d) => 1 / d) as [number, number, number],
  };
}
