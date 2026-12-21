const saturate = (v: number) => Math.max(0,Math.min(1,v));
const channels = [0,1,2];
export function reference(data: Uint8Array, w: number, h: number, width: number, height: number, strength: number) {
  function index(x: number,y: number,n: number,m: number) {
    return Math.max(0,Math.min(x,n-1)) + Math.max(0,Math.min(y,m-1))*n;
  }
  const rgb = (x: number,y: number,c: number) => data[index(x,y,w,h)*4+c]! / 255;
  const luma = (x: number,y: number) => (rgb(x,y,0)+rgb(x,y,2))/2 + rgb(x,y,1);
  function reconstruct(i: number) {
    const u = (i%width+0.5)*w/width - 0.5;
    const v = (Math.floor(i/width)+0.5)*h/height - 0.5;
    const x = Math.floor(u);
    const y = Math.floor(v);
    const four = [[x,y],[x+1,y],[x,y+1],[x+1,y+1]] as const;
    let coherence = 0;
    const [gx,gy] = [[1,0],[0,1]].map(([dx,dy]) => {
      let gradient = 0;
      for (const [a,b] of four) {
        const k = (1-Math.abs(u-a))*(1-Math.abs(v-b));
        const prev = luma(a-dx!,b-dy!);
        const next = luma(a+dx!,b+dy!);
        const m = luma(a,b);
        const span = Math.max(Math.abs(next-m),Math.abs(m-prev));
        if (span) coherence += k * saturate(Math.abs(next-prev)/span)**2;
        gradient += k * (next-prev);
      }
      return gradient;
    });
    const angle = gx!**2 + gy!**2 < 1/32768 ? 0 : Math.atan2(gy!,gx!);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const s = (coherence/2)**2;
    const b = 0.5 - 0.29*s;
    const scale = 1-s+s/Math.max(Math.abs(cos),Math.abs(sin));
    const accum = [0,0,0];
    let total = 0;
    for (let row = y-1; row <= y+2; row++) {
      for (let col = x-1; col <= x+2; col++) {
        if (Math.abs(col-x-0.5)+Math.abs(row-y-0.5)>2) continue;
        const dx = (col-u)*cos + (row-v)*sin;
        const dy = (row-v)*cos - (col-u)*sin;
        const r = Math.min(1/b,(dx*scale)**2+(dy*(1-s/2))**2);
        const weight = (25*(0.4*r-1)**2-9)*(b*r-1)**2/16;
        total += weight;
        for (const c of channels) accum[c] = accum[c]! + weight*rgb(col,row,c);
      }
    }
    return channels.map(c => {
      const values = four.map(([a,b]) => rgb(a,b,c));
      return Math.min(Math.max(...values),Math.max(Math.min(...values),accum[c]!/total));
    });
  }
  const high = Array.from({ length:width*height },(_,i) => reconstruct(i));
  return high.flatMap((centre,i) => {
    const x = i%width;
    const y = Math.floor(i/width);
    const around = [[x-1,y],[x+1,y],[x,y-1],[x,y+1]].map(([a,b]) => high[index(a!,b!,width,height)]!);
    let limit = 3/16;
    for (const c of channels) {
      const neighbours = around.map(p => p[c]!);
      const m = Math.min(...neighbours);
      const M = Math.max(...neighbours);
      limit = Math.min(limit,Math.min(m,centre[c]!)/Math.max(4*M,1e-6),
        (1-Math.max(M,centre[c]!))/Math.max(4*(1-m),1e-6));
    }
    const k = -strength*limit;
    return [...centre.map((v,c) => saturate((v+k*around.reduce((sum,p) => sum+p[c]!,0))/(1+4*k))),1];
  });
}
