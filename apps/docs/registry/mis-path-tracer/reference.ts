import { ggxSampleReflectionCpu, ggxReflectionPdfCpu } from '../ggx-vndf-sampling/ggx-vndf-sampling';
import { ggxSpecularCpu, type Vec3 } from '../ggx-microfacet-brdf/ggx-microfacet-brdf';

// Veach ch. 9: one sample from each technique. Compare ratios rather than tiny squared densities.
export function power(p: number, q: number) {
  return p === 0 ? 0 : 1 / (1 + (q / p) ** 2);
}
export function bounce(view: Vec3, colour: Vec3, roughness: number, u: [number, number]) {
  const angle = 2 * Math.PI * u[1];
  if (!roughness) {
    const radius = Math.sqrt(u[0]);
    const z = Math.sqrt(1 - u[0]);
    return { direction: [radius * Math.cos(angle), radius * Math.sin(angle), z], pdf: z / Math.PI, weight: colour };
  }
  const a = roughness ** 2;
  const direction = ggxSampleReflectionCpu(view, [a, a], u);
  if (direction[2] <= 0) return { direction, pdf: 0, weight: [0, 0, 0] };
  const pdf = ggxReflectionPdfCpu(view, direction, [a, a]);
  const brdf = ggxSpecularCpu([0, 0, 1], view, direction, a, colour);
  return { direction, pdf, weight: brdf.map((v) => (v * direction[2]) / pdf) };
}
// Uniform triangle choice, then uniform area. Reciprocal Jacobian dA/dω.
export function areaPdf(distance: number, cosine: number, area: number, count: number) {
  return distance ** 2 / (count * area * Math.abs(cosine));
}
export function roulette(rgb: Vec3, u: number) {
  const p = Math.max(0.05, Math.min(0.95, Math.max(...rgb)));
  return rgb.map((x) => (u < p ? x / p : 0));
}
