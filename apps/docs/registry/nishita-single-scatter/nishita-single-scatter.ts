export type NishitaVector = readonly [number, number, number];

/** Radii and scale heights in km, sea-level coefficients in inverse km. */
export interface NishitaAtmosphere {
  ground: number;
  top: number;
  heights: readonly [number, number];
  rayleigh: NishitaVector;
  mie: number;
  g: number;
}

export function nishitaEarthCpu(): NishitaAtmosphere {
  return { ground: 6360, top: 6460, heights: [8, 1.2], rayleigh: [0.0058, 0.0135, 0.0331], mie: 0.004, g: 0.8 };
}

function dot(a: NishitaVector, b: NishitaVector) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Linear RGB radiance per unit solar irradiance. Both directions are unit vectors pointing outwards from the observer. */
export function nishitaSingleScatterCpu(
  origin: NishitaVector, direction: NishitaVector, sun: NishitaVector,
  air: NishitaAtmosphere, viewSteps: number, sunSteps: number,
): NishitaVector {
  const black = [0, 0, 0] as const;
  const r2 = dot(origin, origin);
  const b = dot(origin, direction);
  const impact2 = r2 - b * b;
  const floor2 = air.ground ** 2;
  const roof2 = air.top ** 2;
  if (viewSteps <= 0 || sunSteps <= 0 || r2 < floor2 || impact2 >= roof2) return black;
  // Signed distance along the chord from its closest point to the centre.
  const half = Math.sqrt(roof2 - impact2);
  const start = Math.max(b, -half);
  const end = b < 0 && impact2 < floor2 ? -Math.sqrt(floor2 - impact2) : half;
  if (end <= start) return black;
  const step = (end - start) / viewSteps;
  const mu = Math.max(-1, Math.min(1, dot(direction, sun)));
  const { g, heights } = air;
  const phase = 3 * (1 + mu * mu) / (16 * Math.PI);
  const aerosol = phase * 2 * (1 - g * g) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
  const rgb: [number, number, number] = [0, 0, 0];
  let molecules = 0;
  let haze = 0;
  for (let i = 0; i < viewSteps; i++) {
    const x = start + (i + 0.5) * step;
    const radius2 = impact2 + x * x;
    const h = Math.sqrt(radius2) - air.ground;
    const dr = step * Math.exp(-h / heights[0]);
    const dm = step * Math.exp(-h / heights[1]);
    const y = dot(origin, sun) + (x - b) * mu;
    const sunImpact2 = radius2 - y * y;
    if (y >= 0 || sunImpact2 >= floor2) {
      const ds = (Math.sqrt(roof2 - sunImpact2) - y) / sunSteps;
      let r = molecules + dr / 2;
      let m = haze + dm / 2;
      for (let j = 0; j < sunSteps; j++) {
        const altitude = Math.sqrt(sunImpact2 + (y + (j + 0.5) * ds) ** 2) - air.ground;
        r += ds * Math.exp(-altitude / heights[0]);
        m += ds * Math.exp(-altitude / heights[1]);
      }
      air.rayleigh.forEach((beta, c) => {
        rgb[c] = rgb[c]! + Math.exp(-beta * r - air.mie * m) * (phase * beta * dr + aerosol * air.mie * dm);
      });
    }
    molecules += dr;
    haze += dm;
  }
  return rgb;
}
