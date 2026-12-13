/** Beer–Lambert for a slab. Fixture: equal optical depths toward the eye and the sun. */
export function slab(density: number, km: number) {
  const transmission = Math.exp(-32 * density * km);
  return [transmission, 1 - transmission ** 2];
}

/** Inverse of the shader projection, from a longitude/elevation chart. */
export function hemisphere(u: number, v: number) {
  const azimuth = (u - 0.5) * Math.PI * 2;
  const elevation = v * Math.PI / 2;
  return [Math.cos(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.sin(azimuth) * Math.cos(elevation)];
}

export function skyGain(y: number) {
  return 0.8 * (1 - y) + y;
}

// Closed form for a vertical homogeneous slab. Relative height rises by
// distance/thickness. The conditional mean distance to the first extinction
// event is 1/k - L/(exp(kL)-1); L follows from measured transmission.
export function slabSky(transmission: number, density: number, entryHeight: number, thickness: number) {
  const k = 32 * density;
  const mean = (1 + transmission * Math.log(transmission) / (1 - transmission)) / k;
  return (1 - transmission) * skyGain(entryHeight + mean / thickness);
}
