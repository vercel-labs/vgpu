// One simulation metre becomes four scene metres in all three directions.
export const SIZE = 512;
export function islandField() {
  const field = new Float32Array(SIZE*SIZE*4);
  for (let i=0; i<SIZE*SIZE; i++) {
    const x = (i%SIZE-256)/256, z = (Math.floor(i/SIZE)-256)/256;
    const u = x + 0.07*Math.sin(8*z+2*x) + 0.009*Math.sin(24*z-8*x);
    const v = z + 0.06*Math.cos(9*x-3*z) + 0.009*Math.sin(28*x+11*z);
    const cone = (a:number,b:number,r:number,h:number) => h*Math.max(0,1-Math.hypot(u-a,v-b)/r)**1.45;
    const spine = cone(-0.23,-0.11,0.72,79) + cone(0.21,-0.23,0.59,61) + cone(0.32,0.13,0.39,34);
    const shelf = cone(-0.36,0.28,0.46,17) + cone(0.32,0.42,0.27,10) + cone(0.68,-0.39,0.23,21);
    let ridge = 0, a = u, b = v;
    for (let j=0; j<6; j++) {
      ridge += (0.43-Math.abs(Math.sin(7*a + 1.25*Math.sin(5*b))*Math.cos(6*b)))*0.47**j;
      [a,b] = [1.57*a+1.25*b+0.6,1.57*b-1.25*a-0.4];
    }
    const floor = 1.9 - 14*(u*u+v*v) + 1.4*ridge;
    const height = Math.max(-12, floor + shelf + spine*(0.82+0.19*ridge));
    // A fault and two tributaries guide the runoff into a common estuary.
    const course = 0.046*Math.sin(17*z) + 0.017*Math.cos(33*z) - 0.105;
    const stem = x-course;
    const tributary = Math.abs(stem) - Math.max(0,0.25-z)*0.68;
    const bank = Math.min(Math.abs(stem),Math.abs(tributary)+0.008);
    const basin = Math.max(0, Math.min(1, (z+0.16)*5));
    const valley = basin*Math.exp(-bank*13);
    const channel = basin*Math.exp(-bank*bank*4200);
    field[i*4] = height - Math.min(5.2,Math.max(0,height-0.8))*valley - 0.42*channel;
    field[i*4+1] = height>0 ? 0.07+0.19*channel : 0;
    field[i*4+3] = height>2 ? 0.19*channel : 0;
  }
  return field;
}
