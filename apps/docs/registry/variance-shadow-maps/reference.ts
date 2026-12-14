type Moments = readonly [number, number];
function unit(field: string, v: number) {
  if (!(v >= 0 && v <= 1)) throw new RangeError(field);
}
export function varianceShadowEncodeCpu(z: number): Moments {
  unit('z', z);
  return [z, z * z];
}
export function varianceShadowCpu(
  moments: Moments,
  receiver: number,
  floorVariance = 0.00001,
  bleed = 0.2
): number {
  if (moments?.length !== 2) throw new RangeError('moments');
  const [mean, second] = moments;
  unit('moments', mean);
  unit('moments', second);
  unit('receiver', receiver);
  unit('floorVariance', floorVariance);
  if (!(bleed >= 0 && bleed < 1)) throw new RangeError('bleed');
  if (receiver <= mean) return 1;
  const variance = Math.max(floorVariance, second - mean ** 2);
  const bound = variance / (variance + (receiver - mean) ** 2);
  return Math.max(0, (bound - bleed) / (1 - bleed));
}
