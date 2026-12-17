/** Lengths measure vertical water clearance, not horizontal distance to shore. */
export interface ShorelineOptions {
  readonly wetHeight: number;
  readonly surfDepth: number;
}
export interface ShorelineMask {
  readonly water: number;
  readonly wet: number;
  readonly foam: number;
}

function checked(field: string, value: number, low = -Infinity, high = Infinity) {
  if (!Number.isFinite(value) || value < low || value > high) {
    throw new RangeError(`shoreline-mask: ${field} must be finite in [${low}, ${high}]`);
  }
  return value;
}

export function shorelineUniform({wetHeight=0.6, surfDepth=3}: Partial<ShorelineOptions> = {}): ShorelineOptions {
  return {
    wetHeight: checked('wetHeight', wetHeight, 0.001, 10000),
    surfDepth: checked('surfDepth', surfDepth, 0.001, 10000),
  };
}

function ramp(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 3*x**2 - 2*x**3;
}

export function shorelineMaskCpu(options: ShorelineOptions, depth: number, footprint: number): ShorelineMask {
  const {wetHeight, surfDepth} = shorelineUniform(options);
  checked('depth',depth);
  checked('footprint',footprint,0);
  const water = footprint === 0 ? Number(depth >= 0) : ramp((depth+footprint/2)/footprint);
  const wet = ramp((wetHeight+depth+footprint/2)/(wetHeight+footprint));
  const envelope = ramp((surfDepth-depth)/surfDepth);
  return {water, wet, foam: water*envelope};
}
