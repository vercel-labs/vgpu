export interface ThicknessTranslucencyParams {
  distortion: number;
  power: number;
  scale: number;
  ambient: number;
}
type Direction = readonly [number, number, number];
function check(value: number, name: string, max = Infinity) {
  if (!Number.isFinite(value) || value < 0 || value > max)
    throw new RangeError(`thickness-translucency: invalid ${name}`);
}
export function thicknessTranslucencyUniform(
  options: Partial<ThicknessTranslucencyParams> = {},
): ThicknessTranslucencyParams {
  const { distortion = 0.2, power = 4, scale = 1, ambient = 0.05 } = options;
  check(distortion, 'distortion', 1);
  check(power, 'power');
  if (power === 0) throw new RangeError('thickness-translucency: invalid power');
  check(scale, 'scale');
  check(ambient, 'ambient');
  return { distortion, power, scale, ambient };
}
export function thicknessTranslucency(
  normal: Direction,
  toLight: Direction,
  toEye: Direction,
  thickness: number,
  options?: Partial<ThicknessTranslucencyParams>,
) {
  for (const [name, v] of Object.entries({ normal, toLight, toEye }))
    if (v?.length !== 3 || !v.every(Number.isFinite) || Math.abs(Math.hypot(...v) - 1) > 1e-5)
      throw new RangeError(`thickness-translucency: invalid ${name}`);
  check(thickness, 'thickness', 1);
  const { distortion, power, scale, ambient } = thicknessTranslucencyUniform(options);
  const transmission = toEye.reduce((sum, x, i) => sum - x * (toLight[i]! + normal[i]! * distortion), 0);
  return thickness * (ambient + scale * Math.min(1, Math.max(0, transmission)) ** power);
}
