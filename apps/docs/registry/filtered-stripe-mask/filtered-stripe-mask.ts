function valid(field: string, x: number, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(x) || x < min || x > max) throw new RangeError(field);
  return x;
}

export function stripeMaskPointCpu(phase: number, duty = 0.5) {
  const x = valid('phase', phase);
  return Number(x - Math.floor(x) < valid('duty', duty, 0, 1));
}

export function stripeMaskFootprintCpu(dx: number, dy: number) {
  return Math.abs(valid('dx', dx)) + Math.abs(valid('dy', dy));
}

/** Clip each intersected stripe against the filter. Skip complete inner cells for large spans. */
export function stripeMaskCoverageCpu(phase: number, duty = 0.5, width = 0) {
  const point = stripeMaskPointCpu(phase, duty);
  if (valid('width', width, 0) === 0 || duty === 0 || duty === 1) return point;
  const x = phase - Math.floor(phase);
  const half = width / 2;
  if (half === 0) return point;
  const first = Math.floor(x - half);
  const last = Math.floor(x + half);
  const overlap = (k: number) => {
    const start = k - x;
    return Math.max(0, Math.min(half, start + duty) - Math.max(-half, start));
  };
  if (first === last) return overlap(first) / width;
  return (overlap(first) + overlap(last) + (last - first - 1) * duty) / width;
}

/** Preserve the exact box for wide stripes and taper contrast up to Nyquist. */
export function stripeMaskFilteredCpu(phase: number, duty = .5, width = 0) {
  const coverage = stripeMaskCoverageCpu(phase, duty, width);
  const t = Math.max(0, Math.min(1, (.5 - width) * 4));
  return duty + (coverage - duty) * t * t * (3 - 2*t);
}
