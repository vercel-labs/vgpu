import { subpixelMorphologicalArea } from './tables';

const coverage = Uint8Array.from(atob(subpixelMorphologicalArea), c => c.charCodeAt(0));
// Deliberately walk one pixel at a time: the CPU never reads the search table.
export function reference(w: number, h: number, data: Uint8Array) {
  const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h;
  const index = (x: number, y: number) => Math.min(w-1,Math.max(x,0)) + w * Math.min(h-1,Math.max(y,0));
  const pixel = (x: number, y: number, c: number) => data[index(x,y)*4+c]! / 255;
  const l = (x: number, y: number) => pixel(x,y,0)*0.2126 + pixel(x,y,1)*0.7152 + pixel(x,y,2)*0.0722;
  function map<T>(fn: (x: number,y: number) => T) {
    return Array.from({ length:w*h }, (_,i) => fn(i%w,Math.floor(i/w)));
  }
  const edges = map((x,y) => {
    const m = l(x,y);
    const left = l(x-1,y);
    const top = l(x,y-1);
    const west = Math.abs(m-left);
    const north = Math.abs(m-top);
    const peak = Math.max(0.2,west,north,Math.abs(m-l(x+1,y)),Math.abs(m-l(x,y+1)));
    const cutoff = Math.max(peak, Math.abs(top-l(x,y-2)), Math.abs(left-l(x-2,y))) / 2;
    return [+(north >= cutoff), +(west >= cutoff)];
  });
  function area(u: number,v: number,c: number) {
    let result = 0;
    for (let x = Math.floor(u); x <= Math.ceil(u); x++) {
      for (let y = Math.floor(v); y <= Math.ceil(v); y++) {
        result += (1-Math.abs(x-u)) * (1-Math.abs(y-v)) * coverage[(y*160+x)*2+c]!;
      }
    }
    return result;
  }
  function pair(x: number,y: number,axis: number) {
    function edge(t: number,n: number,c = axis) {
      const u = x + (axis ? n : t);
      const v = y + (axis ? t : n);
      return inside(u,v) ? edges[index(u,v)]![c]! : 0;
    }
    if (!edge(0,0)) return [0,0];
    const cross = (t: number,n: number) => edge(t,n,1-axis);
    for (const slope of [-1,1]) {
      const joint = (i: number) => edge(i,slope*i) && cross(i + +(slope > 0),slope*i);
      if (!joint(0)) continue;
      const diagonal = (sign: number) => {
        let d = 0;
        while (d < 8 && joint(sign*(d+1))) d++;
        const t = d*sign;
        const n = slope*t;
        const code = cross(t + +(sign > 0),n + (sign*slope < 0 ? -1 : 1)) + 2*edge(t+sign,n);
        return { d, tile: d + 20*code };
      };
      const a = diagonal(-1);
      const b = diagonal(1);
      if (a.d+b.d >= 2) return [0,1].map(c => area(80+a.tile,b.tile,slope > 0 ? c : 1-c)/255);
    }
    function side(sign: number) {
      let d = 0;
      const boundary = () => sign < 0 ? -d : d+1;
      while (d < 16 && edge(sign*(d+1),0) && !cross(boundary(),0) && !cross(boundary(),-1)) d++;
      const t = boundary();
      const code = 3*cross(t,0)+cross(t,-1);
      return { d, tile: 16*code+Math.sqrt(d), corner: [cross(t,1),cross(t,-2)] };
    }
    const a = side(-1);
    const b = side(1);
    const nearest = [a,b].filter(end => end.d === Math.min(a.d,b.d));
    return [0,1].map(c => {
      const hits = nearest.reduce((sum,end) => sum + end.corner[c]!,0);
      const factor = 1 - 0.75 * hits / nearest.length;
      return Math.round(area(a.tile,b.tile,c)*factor)/255;
    });
  }
  const weights = map((x,y) => [...pair(x,y,0),...pair(x,y,1)]);
  return map((x,y) => {
    const here = weights[index(x,y)]!;
    const n = here[0]!;
    const s = y+1<h ? weights[index(x,y+1)]![1]! : 0;
    const w0 = here[2]!;
    const e = x+1<w ? weights[index(x+1,y)]![3]! : 0;
    const vertical = Math.max(n,s) >= Math.max(w0,e);
    const a = vertical ? n : w0;
    const b = vertical ? s : e;
    return [0,1,2,3].map(c => {
      const m = pixel(x,y,c);
      if (c === 3 || !(a+b)) return m;
      const sample = (t: number) => vertical ? pixel(x,y+t,c) : pixel(x+t,y,c);
      return m + (a*a*(sample(-1)-m) + b*b*(sample(1)-m))/(a+b);
    });
  }).flat();
}
