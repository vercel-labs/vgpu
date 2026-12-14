type Pair = [number, number];
type Vector = [number, number, number];
export interface HighlightShapeParams {
  shift: Pair;
  scale: Pair;
  split: Pair;
  angle: number;
  square: number;
}
function finite(key: string, n: number, max = Infinity, min = 0) {
  if (!Number.isFinite(n) || n < min || n > max) throw new RangeError(key);
  return n;
}
function checked(key: string, pair: Pair): Pair {
  if (pair.length !== 2) throw new RangeError(key);
  const check = (v: number) => key === 'shift' ? finite(key,v,Infinity,-Infinity) : finite(key,v,1);
  return [check(pair[0]),check(pair[1])];
}
export function highlightShapeUniform(p: Partial<HighlightShapeParams> = {}): HighlightShapeParams {
  return {
    shift: checked('shift',p.shift ?? [0,0]), scale: checked('scale',p.scale ?? [0,0]),
    split: checked('split',p.split ?? [0,0]), angle: finite('angle',p.angle ?? 0,Infinity,-Infinity),
    square: finite('square',p.square ?? 0,1),
  };
}
function project(h: Vector, x: number, y: number): Vector {
  if (!(Math.abs(Math.hypot(...h)-1)<.001)) throw new RangeError('h');
  const length = Math.hypot(x,y,h[2]);
  return length < 1e-6 ? [...h] : [x/length,y/length,h[2]/length];
}
export function highlightTranslateCpu(h: Vector,p: Pair) {
  const [x,y] = checked('shift',p);
  return project(h,h[0]+x,h[1]+y);
}
export function highlightScaleCpu(h: Vector,p: Pair) {
  const [x,y] = checked('scale',p);
  return project(h,h[0]-x*h[0],h[1]-y*h[1]);
}
export function highlightSplitCpu(h: Vector,p: Pair) {
  const [x,y] = checked('split',p);
  return project(h,h[0]+(h[0]<0?x:-x),h[1]+(h[1]<0?y:-y));
}
export function highlightSquareCpu(h: Vector,k: number) {
  const theta = Math.acos(Math.min(1,Math.max(Math.abs(h[0]),Math.abs(h[1]))));
  const scale = 1-finite('square',k,1)*Math.sin(2*theta)**2;
  return project(h,scale*h[0],scale*h[1]);
}
export function highlightRotateCpu(h: Vector,a: number) {
  const theta = Math.atan2(h[1],h[0])+finite('angle',a,Infinity,-Infinity);
  const r = Math.hypot(h[0],h[1]);
  return project(h,r*Math.cos(theta),r*Math.sin(theta));
}
export function highlightHalfVectorCpu(h: Vector,p: HighlightShapeParams) {
  const v = highlightRotateCpu(highlightTranslateCpu(h,p.shift),p.angle);
  const pair = highlightSplitCpu(highlightScaleCpu(v,p.scale),p.split);
  return highlightRotateCpu(highlightSquareCpu(pair,p.square),-p.angle);
}
export function highlightMaskCpu(nDotH: number,size: number,w: number) {
  const distance = finite('nDotH',nDotH,1,-1)-(1-finite('size',size,1));
  return finite('w',w)===0 ? Number(distance>0) : Math.min(1,Math.max(0,.5+distance/w));
}

function dot(a: Vector,b: Vector) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
function cross(a: Vector,b: Vector): Vector {
  return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
}
function unit(v: Vector): Vector {
  const length = Math.hypot(...v);
  return v.map(x => x/length) as Vector;
}
export function highlightLocalCpu(n: Vector,tangent: Vector,l: Vector,v: Vector): Vector {
  for (const [name,direction] of Object.entries({n,l,v})) {
    if (!(Math.abs(Math.hypot(...direction)-1)<.001)) throw new RangeError(name);
  }
  if (!tangent.every(Number.isFinite)) throw new RangeError('tangent');
  const sum = l.map((x,i) => x+v[i]!) as Vector;
  if (Math.hypot(...sum)<1e-6) return [0,0,-1];
  const h = unit(sum);
  const b = cross(n,tangent);
  const up: Vector = Math.abs(n[1])>.98 ? [1,0,0] : [0,1,0];
  const u = unit(Math.hypot(...b)<1e-6 ? cross(up,n) : cross(b,n));
  return [dot(h,u),dot(h,cross(n,u)),dot(h,n)];
}
export function highlightLocalAutoCpu(n: Vector,l: Vector,v: Vector): Vector {
  return highlightLocalCpu(n,[0,0,0],l,v);
}
