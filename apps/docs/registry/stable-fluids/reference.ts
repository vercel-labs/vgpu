// Scalar arrays on a periodic lattice. All passes allocate fresh doubles.
export function stableFluidsReference(seed: Float32Array, n: number, dt: number, viscosity: number, confinement: number, iterations: number) {
  const each = (fn: (x:number,y:number)=>number) => Float64Array.from({length:n*n},(_,i)=>fn(i%n,Math.floor(i/n)));
  const at = (a:Float64Array,x:number,y:number) => a[((y%n+n)%n)*n+(x%n+n)%n]!;
  const neighbours = (a:Float64Array,x:number,y:number) => at(a,x-1,y)+at(a,x+1,y)+at(a,x,y-1)+at(a,x,y+1);
  function transport(channel:number) {
    const a = each((x,y)=>seed[(y*n+x)*4+channel]!);
    return each((x,y)=>{
      const i = 4*(y*n+x);
      const px = x-dt*seed[i]!, py = y-dt*seed[i+1]!;
      let total = 0;
      for (let j=Math.floor(py);j<=Math.floor(py)+1;j++) for (let k=Math.floor(px);k<=Math.floor(px)+1;k++) {
        total += at(a,k,j)*(1-Math.abs(k-px))*(1-Math.abs(j-py));
      }
      return total;
    });
  }
  function diffuse(b:Float64Array) {
    let a = b;
    for (let k=0;k<10;k++) a = each((x,y)=>(at(b,x,y)+dt*viscosity*neighbours(a,x,y))/(1+4*dt*viscosity));
    return a;
  }
  let u = diffuse(transport(0)), v = diffuse(transport(1));
  const dye = transport(2);
  if (confinement) {
    const curl = each((x,y)=>(at(v,x+1,y)-at(v,x-1,y)-at(u,x,y+1)+at(u,x,y-1))/2);
    const force = (x:number,y:number,axis:number) => {
      const gx = Math.abs(at(curl,x+1,y))-Math.abs(at(curl,x-1,y));
      const gy = Math.abs(at(curl,x,y+1))-Math.abs(at(curl,x,y-1));
      return dt*confinement*at(curl,x,y)*(axis ? -gx : gy)/(Math.hypot(gx,gy)||1);
    };
    u = each((x,y)=>at(u,x,y)+force(x,y,0));
    v = each((x,y)=>at(v,x,y)+force(x,y,1));
  }
  const div = each((x,y)=>at(u,x,y)-at(u,x-1,y)+at(v,x,y)-at(v,x,y-1));
  let p = each(()=>0);
  for (let k=0;k<iterations;k++) p = each((x,y)=>(2*at(p,x,y)+neighbours(p,x,y)-at(div,x,y))/6);
  const state = new Float64Array(seed.length);
  for (let i=0;i<n*n;i++) {
    const x=i%n,y=Math.floor(i/n);
    state.set([u[i]!+p[i]!-at(p,x+1,y),v[i]!+p[i]!-at(p,x,y+1),dye[i]!,0],4*i);
  }
  return {state,div};
}
