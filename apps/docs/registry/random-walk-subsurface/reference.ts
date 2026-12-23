/**
 * Independent of the shader: photons in a slab `depth` thick with extinction 1, each one alive or absorbed
 * (no weights), entering with a cosine distribution. Returns the shares that come back and that pass through.
 */
export function slabPhotons(albedo: number, depth: number, photons: number, g = 0) {
  let state = 0x9e3779b9;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let [back, through] = [0, 0];
  for (let i = 0; i < photons; i++) {
    let z = 0;
    let slope = Math.sqrt(random());
    for (;;) {
      z -= Math.log(1 - random()) * slope;
      if (z <= 0) {
        back++;
        break;
      }
      if (z >= depth) {
        through++;
        break;
      }
      if (random() >= albedo) break;
      // Henyey-Greenstein by rejection against its peak, then a turn by that angle at a random azimuth.
      let c = 2 * random() - 1;
      if (g) {
        const phase = (x: number) => (1 - g * g) / (1 + g * g - 2 * g * x) ** 1.5;
        const peak = phase(Math.sign(g));
        while (random() * peak > phase(c)) c = 2 * random() - 1;
      }
      slope = slope * c + Math.sqrt((1 - slope * slope) * (1 - c * c)) * Math.cos(2 * Math.PI * random());
    }
  }
  return { back: back / photons, through: through / photons };
}
