import fusilier from './fusilier.gltf.json';
import grey from './grey.gltf.json';

// These two embedded assets have the same uncompressed, single-primitive layout.
function decode(doc: typeof fusilier) {
  const data = Uint8Array.from(atob(doc.buffers[0]!.uri.split(',')[1]!), c => c.charCodeAt(0));
  const offsets = doc.bufferViews.map(b => b.byteOffset);
  const count = doc.accessors[0]!.count;
  const p = new Float32Array(data.buffer,offsets[0],count*3);
  const n = new Float32Array(data.buffer,offsets[1],count*3);
  const indices = new Uint16Array(data.buffer,offsets[2],doc.accessors[2]!.count);
  const vertices = new Float32Array(indices.length*8);
  indices.forEach((id,i)=>{
    vertices.set(p.subarray(3*id,3*id+3),8*i);
    vertices.set(n.subarray(3*id,3*id+3),8*i+4);
  });
  return vertices;
}
export const fish = decode(fusilier);
export const shark = decode(grey);

export function sequence(seed:number) { return () => (seed=seed*16807%2147483647)/2147483647; }

type Point = [number, number, number];
const tau = 2*Math.PI;

// Sweep a profile from the base to a single pole. Derive smooth normals
// from the displaced rings, including the undersides of overhanging plates.
export function reefGarden() {
  const rand = sequence(761);
  // Write straight into the upload buffer instead of accumulating millions
  // of boxed numbers and copying them on each scene creation.
  const vertices = new Float32Array(405000*3*8);
  let cursor=0;
  function emit(v:number[]) {
    vertices.set(v,cursor);
    cursor+=8;
  }
  function surface(sides:number, shade:number[], hue:number, pole:Point,
                   sample:(angle:number, row:number)=>Point) {
    const rings = shade.map((_,j)=>Array.from({length:sides},(_,i)=>sample(tau*i/sides,j)));
    const rows = rings.map((ring,j)=>ring.map((p,i)=>{
      const left=ring[(i+sides-1)%sides]!, right=ring[(i+1)%sides]!;
      const below=rings[j-1]?.[i]??p, above=rings[j+1]?.[i]??pole;
      const ax=above[0]-below[0], ay=above[1]-below[1], az=above[2]-below[2];
      const bx=right[0]-left[0], by=right[1]-left[1], bz=right[2]-left[2];
      const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx;
      const length=Math.hypot(nx,ny,nz);
      return [...p,hue,nx/length,ny/length,nz/length,shade[j]!];
    }));
    const tip=[...pole,hue,0,1,0,0];
    rows.forEach((ring,j)=>{
      const next=rows[j+1];
      for(let i=0;i<sides;i++) {
        const k=(i+1)%sides;
        emit(ring[i]!); emit(next?.[i]??tip); emit(ring[k]!);
        if(next) { emit(ring[k]!); emit(next[i]!); emit(next[k]!); }
      }
    });
    return rings;
  }

  // Staghorn colonies spread near the base and turn upwards at the tips.
  // Start each child inside its parent, before the rounded cap.
  function branch(x:number,y:number,z:number,r:number,h:number,angle:number,lean:number,depth:number,hue:number) {
    const dx=h*lean*Math.cos(angle), dz=h*lean*Math.sin(angle);
    const t=[0,0.51,0.86,0.97], widths=[1,0.81,0.65,0.4];
    const bend=(u:number)=>u*(1.55-0.55*u);
    surface(7,[depth+0.55,depth+0.2,depth,depth*0.75],hue,[x+dx,y+h,z+dz],(a,j)=>{
      const u=t[j]!, w=r*widths[j]!*(1+0.1*Math.sin(3*a+angle+u));
      return [x+dx*bend(u)+w*Math.cos(a),y+h*u,z+dz*bend(u)+w*Math.sin(a)];
    });
    if(!depth) return;
    for(let i=0;i<depth+2;i++) {
      const u=0.48+0.38*i/(depth+1);
      branch(x+dx*bend(u),y+h*u,z+dz*bend(u),r*0.65,h*(0.54+0.42*rand()),
        angle+2.4*i+rand(),0.25+rand()*depth*0.72,depth-1,hue);
    }
  }

  function mound(x:number,y:number,z:number,r:number,h:number,hue:number) {
    const phase=rand()*tau;
    // Rocks sit below the sand. Fold exposed coral skirts back into the rock.
    const rock=hue<0;
    const shade=rock?[2,1.2,0.7,0.3,0.1,0]:[2,1.6,1.2,0.7,0.3,0.1,0];
    return surface(rock?28:20,shade,hue,[x,y+h,z],(a,j)=>{
      if(!rock && j===0) return [x+0.1*r*Math.cos(a),y-0.35*h,z+0.1*r*Math.sin(a)];
      const b=(rock?j:j-1)*Math.PI/12;
      const ripple=0.12*Math.sin(4*a+phase+b)+0.065*Math.cos(7*a-phase-2*b);
      const width=r*Math.cos(b)*(1+ripple);
      return [x+width*Math.cos(a),y+h*Math.sin(b)*(1+ripple*Math.cos(b)),z+width*Math.sin(a)];
    });
  }

  function plate(x:number,y:number,z:number,r:number,hue:number) {
    const phase=rand()*tau;
    const widths=[0.2,0.82,1,0.96,0.67,0.32], heights=[-0.32,0.08,0.22,0.29,0.2,0.13];
    surface(20,[2,1.4,0.35,0,0.15,0.45],hue,[x,y+0.1*r,z],(a,j)=>{
      const w=widths[j]!;
      const radius=r*w*(1+0.12*Math.sin(5*a+phase)+0.05*Math.cos(9*a-phase));
      const lift=0.26*Math.sin(a+phase)+0.09*Math.cos(4*a-phase);
      return [x+radius*Math.cos(a),y+r*(heights[j]!+w*lift),z+radius*Math.sin(a)];
    });
  }

  for(let i=0;i<80;i++) {
    const side=i%2?1:-1;
    const x=15+side*(4.35+rand()*9), z=5+rand()*18;
    const h=0.52+rand()*1.2;
    const rock=mound(x,-0.24,z,h*1.47,h*1.34,-1);
    // Root colonies at vertices of the displaced rock, not an ideal sphere.
    const phase=Math.floor(rand()*28);
    for(let m=0;m<7;m++) {
      const ring=rock[2+Math.floor(rand()*3)]!;
      const [px,y,pz]=ring[(phase+4*m)%ring.length]!;
      const r=0.43+0.47*rand(), hue=rand();
      if(m%2) mound(px,y-0.26*r,pz,r,r*0.97,hue);
      else {
        plate(px,y+0.15*r,pz,r,hue);
        if(m%4===0) plate(px+0.12*r,y+0.36*r,pz,r*0.74,hue);
      }
    }
    for(let k=0;k<3;k++) {
      const a=k*tau/3+rand(), d=0.52*h;
      branch(x+d*Math.cos(a),h*1.13-0.24,z+d*Math.sin(a),0.12+rand()*0.1,
        0.46+h*rand()*0.43,a,0.28+rand()*0.6,2,rand());
    }
  }
  return vertices.subarray(0,cursor);
}
