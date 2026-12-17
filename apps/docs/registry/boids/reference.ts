// All pairs in doubles; accumulate relative quantities, not cell sums.
export function boidsReference(p: Float32Array, v: Float32Array, box: readonly number[], r: number,
  speed: number, dt: number, goal: readonly number[], sphere: readonly number[]) {
  const positions = new Float64Array(p.length), velocities = new Float64Array(v.length);
  const axes = [0,1,2];
  for (let i=0; i<p.length; i+=4) {
    const separation = [0,0,0], social = [0,0,0];
    let n = 0;
    for (let j=0; j<p.length; j+=4) {
      if (i === j) continue;
      const delta = axes.map(k => p[j+k]! - p[i+k]!);
      const distance = Math.hypot(...delta);
      if (distance > r) continue;
      n++;
      if (!distance) separation[((Math.min(i,j)*31+Math.max(i,j))/4)%3]! += i<j ? 1 : -1;
      for (const k of axes) {
        if (distance && distance < r/2) separation[k]! -= delta[k]! * (1/distance - 2/r);
        social[k]! += 2*(v[j+k]! - v[i+k]!) + delta[k]!;
      }
    }
    const seek = axes.map(k => goal[k]! - p[i+k]!);
    const away = axes.map(k => p[i+k]! - sphere[k]!);
    const distance = Math.hypot(...away);
    const repel = sphere[3] ? Math.min(1,Math.max(0,1-(distance-sphere[3])/r)) : 0;
    const next = axes.map(k => {
      const steering = 8*separation[k]! + social[k]! / Math.max(n,1) + 0.6*seek[k]!/(Math.hypot(...seek)||1)
        + 12*repel*(distance ? away[k]!/distance : Number(k===0));
      return v[i+k]! + dt*steering;
    });
    for (const k of axes) {
      const u = next[k]! / Math.max(1,Math.hypot(...next)/speed);
      const reach = Math.min(dt * speed, box[k]! / 4);
      const x = p[i+k]!;
      const clearance = u < 0 ? x : box[k]! - x;
      const magnitude = Math.min(Math.abs(u), reach / dt);
      const sign = clearance <= reach * 1.000001 ? -Math.sign(u) : Math.sign(u);
      velocities[i+k] = sign * magnitude;
      positions[i+k] = x + dt * velocities[i+k]!;
    }
  }
  return {positions, velocities};
}
