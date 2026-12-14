/** Lengths measure vertical water clearance, not horizontal distance to shore. */
export interface ShorelineOptions {
  readonly wetHeight: number;
  readonly surfDepth: number;
  readonly spacing: number;
  readonly speed: number;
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

export function shorelineUniform({wetHeight=0.6, surfDepth=3, spacing=1.2, speed=0.4}: Partial<ShorelineOptions> = {}): ShorelineOptions {
  return {
    wetHeight: checked('wetHeight', wetHeight, 0.001, 10000),
    surfDepth: checked('surfDepth', surfDepth, 0.001, 10000),
    spacing: checked('spacing', spacing, 0.001, 10000),
    speed: checked('speed', speed, -100, 100),
  };
}

function ramp(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 3*x**2 - 2*x**3;
}

export function shorelinePhaseCpu(options: ShorelineOptions, time: number, offset: number) {
  const {speed, spacing} = shorelineUniform(options);
  const cycles = checked('time',time)*speed/spacing + checked('offset',offset);
  return cycles - Math.floor(cycles);
}

export function shorelineCrestCpu(cycles: number, span: number) {
  // cos^4 as a Fourier sum. The constant survives arbitrary phase averaging.
  const a = 2*Math.PI*checked('cycles',cycles);
  checked('span',span,0);
  return 3/8 + Math.cos(a)*ramp(1-2*span)/2 + Math.cos(2*a)*ramp(1-4*span)/8;
}

export function shorelineMaskCpu(options: ShorelineOptions, depth: number, footprint: number, phase: number): ShorelineMask {
  const {wetHeight, surfDepth, spacing} = shorelineUniform(options);
  checked('depth',depth);
  checked('footprint',footprint,0);
  checked('phase',phase);
  const water = footprint === 0 ? Number(depth >= 0) : ramp((depth+footprint/2)/footprint);
  const wet = ramp((wetHeight+depth+footprint/2)/(wetHeight+footprint));
  const envelope = ramp((surfDepth-depth)/surfDepth);
  return {water, wet, foam: water*envelope*shorelineCrestCpu(phase+depth/spacing,footprint/spacing)};
}
