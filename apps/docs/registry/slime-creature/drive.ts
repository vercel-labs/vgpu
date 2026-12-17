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
  private ready = false;
  private load = 0;
  private launch = 0;
  private brace = 0;
  private shock = 0;
  private reunion = 0;
  private glanceX = 0;
  private glanceZ = 0;
  private strain = 0;
  private rate = 0;
  private turning = false;
  private cooldown = 0;
  lookX = 0;
  lookZ = 0;
  squeeze = 0;
  thrust = 1;
  brake = 0;
  lift = 0;
  seek = 0;
  flee = 0;
  rest = 0.53;

  startled() {
    this.shock = 0.58;
    this.launch = this.brace = this.load = 0;
    this.ready = false;
  }
  separated() {
    this.reunion = 1.35;
  }
  private firstLid = new Lid(193, 3.61);
  private secondLid = new Lid(7351, 3.02);
  get eyes() {
    return [this.lookX, this.lookZ, this.firstLid.open, 1 + 0.24 * Math.min(1, this.shock * 4)] as const;
  }
  get otherLid() {
    return this.secondLid.open;
  }
  step(h: number, dx: number, dz: number, vx: number, vz: number, paired: boolean) {
    this.time += h;
    this.firstLid.tick(h);
    this.secondLid.tick(h);
    const dist = Math.hypot(dx, dz),
      speed = Math.hypot(vx, vz);
    const closing = (vx * dx + vz * dz) / Math.max(0.01, dist);
    // Look through the stop, then let the damped gaze settle back.
    const scale = 1 / Math.sqrt(0.32 + dist * dist);
    const lead = 1 / (1 + dist * dist);
    this.glanceX += h * (620 * ((dx - 0.12 * vx * lead) * scale - this.lookX) - 28 * this.glanceX);
    this.glanceZ += h * (620 * ((dz - 0.12 * vz * lead) * scale - this.lookZ) - 28 * this.glanceZ);
    this.lookX += h * this.glanceX;
    this.lookZ += h * this.glanceZ;
    this.shock = Math.max(0, this.shock - h);
    this.reunion = paired ? Math.max(0, this.reunion - h) : 0;
    this.brace = Math.max(0, this.brace - h);
    this.launch = Math.max(0, this.launch - h);
    this.cooldown = Math.max(0, this.cooldown - h);
    if (!paired && dist < 0.48 && speed < 0.54) this.ready = true;
    // A genuine reversal needs time to arrest the old direction. Ignore
    // tiny pointer corrections and the overshoot of an ordinary stop.
    if (!paired && !this.cooldown && dist > 1.35 && speed > 2.6 && closing < -0.38 * speed) {
      this.turning = true;
      this.load = 0.18;
      this.cooldown = 0.65;
      this.launch = 0;
      this.ready = false;
    } else if (!paired && this.ready && dist > 0.85) {
      this.ready = false;
      this.turning = false;
      this.load = 0.21;
    }
    if (this.load > 0) {
      this.load = Math.max(0, this.load - h);
      if (!this.load) this.launch = 0.26;
    }
    if (
      !paired &&
      !this.load &&
      !this.launch &&
      speed > 2.4 &&
      closing > 0 &&
      dist < speed * 0.24 &&
      !this.brace
    ) {
      this.brace = 0.19;
    }
    this.brake = this.load && this.turning ? 1 : Math.min(1, this.brace * 10);
    const gathering = this.load > 0 || (this.reunion > 0 && this.reunion < 0.29);
    const resting = paired ? this.reunion > 0.29 : dist < 0.6 && speed < 0.8;
    const breath = resting ? Math.sin(Math.PI * this.time) : 0;
    // A damped muscle spring receives the braking load. Its ring-down
    // changes local bond lengths and vertical pressure, not mesh scale.
    this.rate += h * (530 * (this.brake - this.strain) - 8 * this.rate);
    this.strain += h * this.rate;
    const flinch = this.shock > 0.38;
    this.rest = 0.53 * (1 + 0.056 * breath - 0.043 * this.strain);
    this.squeeze = flinch ? -1.1 : gathering ? 1.18 : 0.88 * this.strain + 0.22 * breath;
    this.lift = this.launch > 0 ? (90 * this.launch) / 0.26 : 0;
    const ramp = 1 - Math.max(0, (this.launch - 0.09) / 0.17);
    this.thrust =
      this.load > 0
        ? this.turning
          ? -0.08
          : -0.23
        : (0.52 + 0.48 * ramp) * Math.min(1, 24 / Math.min(32, Math.max(0.01, 12 * dist)));
    this.flee = -0.46 * Math.min(1, Math.max(0, (0.38 - this.shock) / 0.22));
    this.seek = this.reunion > 0.29 ? 0.028 : this.reunion > 0 ? -0.19 : 0.24;
  }
}
