/** Beer–Lambert for a slab. Powder uses the absorbed fraction over twice its thickness. */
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
  return 0.85 * (1 - y) + 1.65 * y;
}
