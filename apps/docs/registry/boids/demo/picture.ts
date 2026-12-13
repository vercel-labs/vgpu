import { draw, type Frame, type Gpu, type Target } from 'vgpu';
import { createBoids } from '../boids';
import shader from './school.wgsl';

export const TIME = 0;
export async function createFlockPicture(gpu: Gpu) {
  const count = 2400;
  const positions = new Float32Array(4*count), velocities = new Float32Array(4*count);
  let seed = 19;
  const random = () => (seed=seed*16807%2147483647)/2147483647;
  for (let i=0;i<count;i++) {
    const a = 5.6*random()-2.2;
    const r = 9+5*Math.sin(a*2)+5*(random()+random()-1);
    positions.set([24+1.35*r*Math.cos(a),13.5+0.79*r*Math.sin(a),random()*5,0],4*i);
    velocities.set([-2.7*Math.sin(a),1.7*Math.cos(a),0,0],4*i);
  }
  const flock = await createBoids(gpu,{positions,velocities,dimensions:[48,27,5],obstacle:[24,13.5,2.5,5]});
  const arrows = draw(gpu,{shader,vertices:3,instances:count});
  let last = -1/60;
  return {
    encode(frame: Frame, output: Target, time: number) {
      flock.set({goal:[24+14*Math.cos(time*0.32),13.5+8*Math.sin(time*0.32),2.5]});
      flock.encode(frame,Math.min(0.05,Math.max(0.001,time-last)));
      last = time;
      arrows.set({positions:flock.positions,velocities:flock.velocities});
      frame.pass(output,arrows);
    },
    dispose() { arrows.dispose(); flock.dispose(); },
  };
}
