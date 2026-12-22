import { thinFilmColorMatchingCpu } from '../thin-film-iridescence/thin-film-iridescence';

/**
 * Planck's law integrated against the CIE 1931 observer, nanometre by nanometre: linear Rec. 709 at luminance 1
 * (negative outside the gamut), and the luminance itself. Written from the physics, not from the fit.
 */
export function planckReference(kelvin: number) {
  const xyz = [0, 0, 0];
  for (let nm = 360; nm <= 830; nm++) {
    const metres = nm * 1e-9;
    const radiance = 1.191042972e-16 / metres ** 5 / Math.expm1(1.438776877e-2 / (metres * kelvin));
    thinFilmColorMatchingCpu(nm).forEach((w, i) => { xyz[i]! += w * radiance; });
  }
  const [x, y, z] = xyz as [number, number, number];
  return {
    luminance: y,
    rgb: [3.2404542 * x - 1.5371385 * y - 0.4985314 * z, -0.969266 * x + 1.8760108 * y + 0.041556 * z, 0.0556434 * x - 0.2040259 * y + 1.0572252 * z].map((c) => c / y),
  };
}
