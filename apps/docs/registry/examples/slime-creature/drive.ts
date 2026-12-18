// Separate deterministic streams keep reset and native captures repeatable.
class Lid {
  constructor(
    private seed: number,
    private remaining: number,
  ) {}
  tick(h: number) {
    this.remaining -= h;
    if (this.remaining < -0.105) {
      this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
      this.remaining = 2.5 + (3.5 * this.seed) / 4294967296;
    }
  }
  get open() {
    return 1 - 0.93 * Math.max(0, 1 - Math.abs(this.remaining) / 0.105);
  }
}

// Fixed-step muscle and gaze controller. The body receives forces only.
export class Drive {
  private time = 0;
  phase: 'idle' | 'load' | 'push' | 'flight' | 'land' | 'shock' | 'wait' = 'idle';
  private elapsed = 0;
  private shock = 0;
  private glanceX = 0;
  private glanceZ = 0;
  lookX = 0;
  lookZ = 0;
  squeeze = 0;
  rest = 0.53;
  private enter(phase: Drive['phase']) {
    this.phase = phase;
    this.elapsed = 0;
  }
  startled() {
    this.shock = 0.58;
    this.enter('shock');
  }
  separated() {
    this.enter('wait');
  }
  private firstLid = new Lid(193, 3.61);
  private secondLid = new Lid(7351, 3.02);
  get eyes() {
    return [this.lookX, this.lookZ, this.firstLid.open, 1 + 0.24 * Math.min(1, this.shock * 4)] as const;
  }
  get otherLid() {
    return this.secondLid.open;
  }
  step(h: number, dx: number, dz: number, vx: number, vz: number, paired: boolean, support = 1, vy = 0) {
    this.time += h;
    this.firstLid.tick(h);
    this.secondLid.tick(h);
    const dist = Math.hypot(dx, dz);
    // Look through the stop, then let the damped gaze settle back.
    const scale = 1 / Math.sqrt(0.32 + dist * dist);
    const lead = 1 / (1 + dist * dist);
    this.glanceX += h * (620 * ((dx - 0.12 * vx * lead) * scale - this.lookX) - 28 * this.glanceX);
    this.glanceZ += h * (620 * ((dz - 0.12 * vz * lead) * scale - this.lookZ) - 28 * this.glanceZ);
    this.lookX += h * this.glanceX;
    this.lookZ += h * this.glanceZ;
    this.shock = Math.max(0, this.shock - h);
    this.elapsed += h;
    const supported = support > 0.055;
    const wantsHop = paired || dist > 0.82;
    switch (this.phase) {
      case 'shock':
        if (this.elapsed > 0.18) this.enter('load');
        break;
      case 'wait':
        if (!paired) this.enter('idle');
        else if (this.elapsed > 0.66) this.enter('load');
        break;
      case 'idle':
        if (wantsHop && supported) this.enter('load');
        break;
      case 'load':
        if (!paired && dist < 0.45) this.enter('idle');
        else if (this.elapsed > 0.19 && supported) this.enter('push');
        break;
      case 'push':
        this.enter('flight');
        break;
      case 'flight':
        if (this.elapsed > 0.12 && supported && vy < 0.5) this.enter('land');
        break;
      case 'land':
        if (this.elapsed > 0.17) this.enter('idle');
        break;
    }
    const breath = this.phase === 'idle' || this.phase === 'wait' ? Math.sin(Math.PI * this.time) : 0;
    const load = this.phase === 'load' ? Math.min(1, this.elapsed * 10) : 0;
    const landing = this.phase === 'land' ? Math.exp(-this.elapsed * 9) : 0;
    this.squeeze = this.phase === 'shock' ? -1 : load + landing + 0.2 * breath;
    this.rest = 0.53 * (1 + 0.05 * breath - 0.085 * load - 0.035 * landing);
  }
}
