// One fixed-step motor. Its outputs are accelerations, never positions.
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
  lookX = 0;
  lookZ = 0;
  squeeze = 0;
  thrust = 1;
  brake = 0;
  lift = 0;
  seek = 0.093;

  startled() {
    this.shock = 0.22;
    this.launch = this.brace = this.load = 0;
    this.ready = false;
  }
  separated() {
    this.reunion = 1.03;
  }
  get eyes() {
    const blink = Math.max(0, 1 - Math.abs((this.time % 3.83) - 2.91) / 0.096);
    return [this.lookX, this.lookZ, 1 - 0.92 * blink, 1 + 0.21 * Math.min(1, this.shock * 9)] as const;
  }
  step(h: number, dx: number, dz: number, vx: number, vz: number, paired: boolean) {
    this.time += h;
    const dist = Math.hypot(dx, dz),
      speed = Math.hypot(vx, vz);
    // Damped saccade responds immediately, before the muscles load.
    const scale = 1 / Math.sqrt(0.4 + dist * dist);
    this.glanceX += h * (440 * (dx * scale - this.lookX) - 24 * this.glanceX);
    this.glanceZ += h * (440 * (dz * scale - this.lookZ) - 24 * this.glanceZ);
    this.lookX += h * this.glanceX;
    this.lookZ += h * this.glanceZ;
    this.shock = Math.max(0, this.shock - h);
    this.reunion = paired ? Math.max(0, this.reunion - h) : 0;
    this.brace = Math.max(0, this.brace - h);
    this.launch = Math.max(0, this.launch - h);
    if (!paired && dist < 0.48 && speed < 0.54) this.ready = true;
    if (!paired && this.ready && dist > 0.85) {
      this.ready = false;
      this.load = 0.21;
    }
    if (this.load > 0) {
      this.load = Math.max(0, this.load - h);
      if (!this.load) this.launch = 0.17;
    }
    // Compare time to target with braking time. Leading particles dig in
    // while the rear is still carrying its momentum through the springs.
    const closing = (vx * dx + vz * dz) / Math.max(0.01, dist);
    if (!paired && !this.load && !this.launch && speed > 3.1 && (closing < 0 || dist < speed * 0.18))
      this.brace = 0.13;
    this.brake = Math.min(1, this.brace * 11);
    const gathering = this.load > 0 || (this.reunion > 0 && this.reunion < 0.24);
    const resting = !paired && dist < 0.55 && speed < 0.65;
    const breath = resting ? Math.sin(this.time * 3.6) : 0;
    this.squeeze = this.shock > 0 ? 0.7 : gathering ? 1 : this.brake + 0.12 * breath;
    this.lift = this.launch > 0 ? 34 : 0;
    this.thrust = this.load > 0 ? -0.36 : this.launch > 0 ? 1.65 : 1;
    this.seek = this.reunion > 0.24 ? 0.035 : this.reunion > 0 ? -0.085 : 0.21;
  }
}
