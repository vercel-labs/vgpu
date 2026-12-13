// Double precision reference. Scatter each donor's water and load instead
// of gathering in parallel, so the budget can be checked independently.
export function virtualPipeStepCpu(size: number, state: Float64Array, flux: Float64Array,
  dt: number, rain = 0, evaporation = 0) {
  const water = state.slice();
  const result = state.slice();
  const pipes = new Float64Array(state.length);
  const speed = new Float64Array(size*size);
  const adjacent = (i: number) => [i/4%size ? i-4 : i, i/4%size < size-1 ? i+4 : i,
    i >= 4*size ? i-4*size : i, i+4*size < state.length ? i+4*size : i];
  for (let i=0; i<state.length; i+=4) {
    water[i+1] = state[i+1]! + dt*(rain+state[i+3]!);
    result[i+1] = water[i+1]!;
    result[i+2] = 0;
  }
  for (let i=0; i<state.length; i+=4) {
    const head = (j: number) => water[j]! + water[j+1]!;
    const flows = adjacent(i).map((j,k) => i===j ? 0 : Math.max(0, flux[i+k]! + dt*9.81*(head(i)-head(j))));
    const total = flows.reduce((a,b) => a+b);
    adjacent(i).forEach((j,k) => {
      const f = flows[k]! * (total ? Math.min(1,water[i+1]!/(dt*total)) : 0);
      pipes[i+k] = f;
      result[i+1]! -= dt*f;
      result[j+1]! += dt*f;
    });
  }
  for (let i=0; i<state.length; i+=4) {
    const net = adjacent(i).map((j,k) => i===j ? 0 : pipes[i+k]! - pipes[j+(k^1)]!);
    result[i+1] = Math.max(0,result[i+1]!);
    speed[i/4] = Math.hypot(net[1]!-net[0]!,net[3]!-net[2]!)/Math.max(0.001,water[i+1]!+result[i+1]!);
  }
  for (let i=0; i<state.length; i+=4) {
    const b = adjacent(i).map(j => state[j]!);
    const slope = Math.hypot(b[1]!-b[0]!, b[3]!-b[2]!)/2;
    const capacity = result[i+1]! > 0 ? 0.5*Math.sin(Math.atan(slope))*speed[i/4]! : 0;
    const transfer = dt*(capacity-state[i+2]!);
    const sediment = state[i+2]! + transfer;
    result[i] = state[i]! - transfer;
    result[i+2]! += sediment;
    adjacent(i).forEach((j,k) => {
      const amount = water[i+1]! ? sediment*dt*pipes[i+k]!/water[i+1]! : 0;
      result[i+2]! -= amount;
      result[j+2]! += amount;
    });
    result[i+1]! *= 1-evaporation*dt;
  }
  return {state: result, flux: pipes};
}
