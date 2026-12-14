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
    positions.set([48*random(),27*random(),5*random(),0],4*i);
    velocities.set([random()-0.5,random()-0.5,random()-0.5,0],4*i);
  }
  const flock = await createBoids(gpu,{
    positions, velocities, size:[48,27,5], radius:1.5,
    weights:{goal:0.78,alignment:3},maxSpeed:4,
  });
  const arrows = draw(gpu,{shader,vertices:3,instances:count});
  let last = -1/60;
  function step(frame: Frame, time: number) {
      flock.set({goal:[24+14*Math.cos(time*0.32),13.5+4*Math.sin(time*0.32),2.5]});
      flock.encode(frame,Math.min(0.05,Math.max(0.001,time-last)));
      last = time;
  }
  return {
    step,
    encode(frame: Frame, output: Target, time: number) {
      step(frame,time);
      arrows.set({positions:flock.positions,velocities:flock.velocities});
      frame.pass(output,arrows);
    },
    dispose() { arrows.dispose(); flock.dispose(); },
  };
}
