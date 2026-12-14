// Small-grid oracle. Invert the periodic stencil in the Fourier basis, not by
// iteration. The constant pressure mode is arbitrary; choose zero mean.
export function stableFluidsReference(seed: Float32Array, n: number, dt: number, viscosity: number, confinement: number) {
  const each = (fn: (x:number,y:number)=>number) => Float64Array.from({length:n*n},(_,i)=>fn(i%n,Math.floor(i/n)));
  const at = (a:Float64Array,x:number,y:number) => a[((y%n+n)%n)*n+(x%n+n)%n]!;
  const phase = 2*Math.PI/n;
  function invert(rhs:Float64Array, mass:number, laplacian:number) {
    const green = each((x,y)=>{
      let value=0;
      for(let l=0;l<n;l++) for(let k=0;k<n;k++) {
        const eigenvalue=mass+laplacian*(2*Math.cos(phase*k)+2*Math.cos(phase*l)-4);
        if (eigenvalue) value+=Math.cos(phase*(k*x+l*y))/eigenvalue;
      }
      return value/(n*n);
    });
    return each((x,y)=>{
      let value=0;
      for(let j=0;j<n;j++) for(let i=0;i<n;i++) value+=at(rhs,i,j)*at(green,x-i,y-j);
      return value;
    });
  }
  // Interpolate in physical space, translating each lattice independently.
  const fields = [0,1,2].map(c=>each((x,y)=>seed[4*(x+n*y)+c]!));
  function sample(c:number,x:number,y:number) {
    const a=x-(c===0?0.5:0), b=y-(c===1?0.5:0);
    let value=0;
    for(let j=Math.floor(b);j<=Math.floor(b)+1;j++) for(let i=Math.floor(a);i<=Math.floor(a)+1;i++)
      value+=at(fields[c]!,i,j)*(1-Math.abs(a-i))*(1-Math.abs(b-j));
    return value;
  }
  function transport(c:number) {
    return each((i,j)=>{
      const x=i+(c===0?0.5:0), y=j+(c===1?0.5:0);
      return sample(c,x-dt*sample(0,x,y),y-dt*sample(1,x,y));
    });
  }
  let u=invert(transport(0),1,-viscosity*dt), v=invert(transport(1),1,-viscosity*dt);
  const dye=transport(2);
  if (confinement) {
    const curl=each((x,y)=>at(v,x+1,y)-at(v,x,y)-at(u,x,y+1)+at(u,x,y));
    const force=(x:number,y:number,axis:number)=>{
      const gx=Math.abs(at(curl,x+1,y))-Math.abs(at(curl,x-1,y));
      const gy=Math.abs(at(curl,x,y+1))-Math.abs(at(curl,x,y-1));
      return dt*confinement*at(curl,x,y)*(axis?-gx:gy)/(Math.hypot(gx,gy)||1);
    };
    u=each((x,y)=>at(u,x,y)+(force(x,y,0)+force(x,y-1,0))/2);
    v=each((x,y)=>at(v,x,y)+(force(x,y,1)+force(x-1,y,1))/2);
  }
  const div=each((x,y)=>at(u,x,y)-at(u,x-1,y)+at(v,x,y)-at(v,x,y-1));
  const p=invert(div,0,1);
  const state=new Float64Array(seed.length);
  for(let i=0;i<n*n;i++) {
    const x=i%n,y=Math.floor(i/n);
    state.set([u[i]!+p[i]!-at(p,x+1,y),v[i]!+p[i]!-at(p,x,y+1),dye[i]!,0],4*i);
  }
  return {state,div};
}
