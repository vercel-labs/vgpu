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

// Radial growing tips with tapering forks. Keep the central sand channel open.
export function reefGarden() {
  const rand=sequence(761);
  const vertices:number[]=[];
  const tau=2*Math.PI;
  function branch(x:number,y:number,z:number,r:number,height:number,angle:number,lean:number,depth:number,hue:number) {
    const dx=lean*height*Math.cos(angle), dz=lean*height*Math.sin(angle);
    const endY=y+height;
    function corner(k:number,top:number) {
      const a=k*tau/6, c=Math.cos(a), s=Math.sin(a);
      const width=r*(top?0.62:1);
      vertices.push(x+top*dx+c*width,y+top*height,z+top*dz+s*width,hue,c,0.25-lean*Math.cos(angle-a),s,depth);
    }
    for (let k=0;k<6;k++) {
      corner(k,0);corner(k,1);corner(k+1,0);
      corner(k+1,0);corner(k,1);corner(k+1,1);
      if (!depth) {
        corner(k,1);corner(k+1,1);
        vertices.push(x+dx,endY+r*0.4,z+dz,hue,0,1,0,depth);
      }
    }
    if (depth) for (let i=0;i<3;i++) branch(x+dx,endY-r*0.26,z+dz,r*0.58,height*(0.52+0.41*rand()),angle+i*2.1+rand(),rand()*1.5,depth-1,hue);
  }
  // Low cushions of encrusting coral and scalloped, overlapping plates.
  function head(x:number,y:number,z:number,r:number,h:number,hue:number) {
    const phase=rand()*tau;
    function point(i:number,j:number) {
      const a=tau*i/14, b=1.55*j/5;
      const edge=0.94+0.11*Math.sin(a*5+phase)+0.07*Math.cos(a*8-phase);
      const c=Math.cos(a)*Math.cos(b), s=Math.sin(a)*Math.cos(b);
      vertices.push(x+c*r*edge,y+h*Math.sin(b)*edge,z+s*r*edge,hue,c,Math.sin(b),s,j===0?2:0);
    }
    for(let i=0;i<14;i++) for(let j=0;j<5;j++) {
      point(i,j);point(i,j+1);point(i+1,j);
      point(i+1,j);point(i,j+1);point(i+1,j+1);
    }
  }
  for(let i=0;i<95;i++) {
    const side=i%2?1:-1;
    const x=15+side*(4.2+rand()*9), z=5+rand()*18;
    const h=0.4+rand()*1.35;
    head(x,-0.24,z,h*1.55,h*1.45,-1);
    for(let m=0;m<16;m++) {
      const angle=rand()*tau, r=rand();
      const width=0.18+0.46*rand();
      head(x+Math.cos(angle)*r*h*1.3,h*(1.11-0.55*r*r)-0.2,z+Math.sin(angle)*r*h*1.3,width,width*(m%3?0.33:1.1),rand());
    }
    for(let k=0;k<3;k++) branch(x+rand()-0.5,h*0.65,z+rand()-0.5,0.092+rand()*0.125,h*(0.15+0.46*rand()),rand()*tau,0.6,3,rand());
  }
  return new Float32Array(vertices);
}
