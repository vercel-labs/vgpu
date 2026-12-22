/** The shader's colour of a hot body, in doubles. Same fit, same names with `Cpu`. */
type Rgb = [number, number, number];
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
function check(name: string, kelvin: number) {
  if (!(Number.isFinite(kelvin) && kelvin > 0)) throw new RangeError(`blackbodyColor: ${name} must be a temperature above 0 kelvin, got ${kelvin}.`);
}
function stops(kelvin: number): number {
  const u = 1000 / clamp(kelvin, 250, 20000);
  const planck = 25.6924464 * u;
  return 37.3067 + u * (-1.16775 + u * (2.73713 - 0.371935 * u)) - planck * Math.LOG2E - Math.log2(-Math.expm1(-planck));
}
export function blackbodyLuminanceCpu(kelvin: number, reference: number): number {
  check('kelvin', kelvin);
  check('reference', reference);
  return 2 ** (stops(kelvin) - stops(reference));
}
export function blackbodyChromaCpu(kelvin: number): Rgb {
  check('kelvin', kelvin);
  const u = 1000 / clamp(kelvin, 700, 20000);
  const fit = (...c: number[]) => Math.max(0, c.reduceRight((sum, k) => sum * u + k, 0));
  return [
    fit(0.655894, 1.34422, 9.5436, -14.415, 11.3349, -5.14356, 0.992025),
    fit(0.964125, 0.72932, -4.62897, 5.01236, -2.4297, 0.479234),
    fit(2.43773, -12.4403, 24.9247, -25.2037, 12.7431, -2.55854),
  ];
}
export function blackbodyColorCpu(kelvin: number, reference: number): Rgb {
  const y = blackbodyLuminanceCpu(kelvin, reference);
  return blackbodyChromaCpu(kelvin).map((c) => c * y) as Rgb;
}
