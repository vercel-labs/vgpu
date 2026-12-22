/** Integrated linear light followed by the fraction of the background still visible. */
export type VolumeSegment = readonly [number, number, number, number];

export function volumeSegmentStartCpu(): VolumeSegment {
  return [0, 0, 0, 1];
}

export function volumeSegmentStepCpu(
  front: VolumeSegment,
  source: readonly [number, number, number],
  extinction: number,
  distance: number,
): VolumeSegment {
  const length = Math.max(0, distance);
  const sigma = Math.max(0, extinction);
  const depth = sigma * length;
  const weight = front[3] * (sigma === 0 ? length : -Math.expm1(-depth) / sigma);
  return [
    front[0] + source[0] * weight,
    front[1] + source[1] * weight,
    front[2] + source[2] * weight,
    front[3] * Math.exp(-depth),
  ];
}
