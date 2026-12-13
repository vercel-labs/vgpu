export interface VirtualPipeMaterial {
  capacity?: number;
  dissolve?: number;
  deposit?: number;
  minTilt?: number;
  depthRamp?: number;
}

// Double precision reference. Scatter each donor's water and load instead
// of gathering in parallel, so the budget can be checked independently.
export function virtualPipeStepCpu(size: number, state: Float64Array, flux: Float64Array,
  dt: number, rain = 0, evaporation = 0, material: VirtualPipeMaterial = {}) {
  const {capacity=0.5, dissolve=1, deposit=1, minTilt=0, depthRamp=0} = material;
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
    const x = (i/4)%size, z = Math.floor(i/4/size);
    const span = (j: number) => j===0 || j===size-1 ? 1 : 2;
    const slope = Math.hypot((b[1]!-b[0]!)/span(x), (b[3]!-b[2]!)/span(z));
    const tilt = Math.max(minTilt, Math.atan(slope));
    const depth = result[i+1]!;
    const ramp = depthRamp>0 ? Math.min(1,depth/depthRamp) : 1;
    const limit = depth>0 ? capacity*Math.sin(tilt)*speed[i/4]!*ramp : 0;
    const excess = limit-state[i+2]!;
    const transfer = dt*(excess>0 ? dissolve : deposit)*excess;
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
