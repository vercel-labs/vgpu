import { virtualPipeInitial } from '../../virtual-pipe-erosion/erosion';

// Seed only topography: offset volcanic cones, a shelf and small relief.
// No river mask, water, sediment, spring or painted channel in this field.
export const SIZE = 320;
export const BAKE_STEPS = 640;
export function islandField() {
  const bed = Float32Array.from({length:SIZE*SIZE}, (_,i) => {
    const x = (i%SIZE-SIZE/2)*2/SIZE, z = (Math.floor(i/SIZE)-SIZE/2)*2/SIZE;
    const u = x + 0.058*Math.sin(8*z+2*x) + 0.013*Math.sin(24*z-8*x);
    const v = z + 0.068*Math.cos(9*x-3*z) + 0.013*Math.sin(28*x+11*z);
    const cone = (a:number,b:number,r:number,h:number) => h*Math.max(0,1-Math.hypot(u-a,v-b)/r)**1.45;
    const spine = cone(-0.23,-0.11,0.72,56) + cone(0.21,-0.23,0.59,46) + cone(0.32,0.13,0.39,21);
    const shelf = cone(-0.36,0.28,0.46,11) + cone(0.32,0.42,0.27,8) + cone(0.68,-0.39,0.23,18);
    let relief = 0, a = 10*u, b = 10*v;
    for (let j=0; j<5; j++) {
      relief += (0.45-Math.abs(Math.sin(a+Math.sin(b))*Math.cos(b)))*0.51**j;
      [a,b] = [1.57*a+1.25*b+0.6,1.57*b-1.25*a-0.4];
    }
    const base = 1.55 - 10*(u*u+v*v) + 1.5*relief;
    return Math.max(-9,base + shelf + spine*(0.79+0.35*relief));
  });
  return virtualPipeInitial(SIZE,{bed});
}
