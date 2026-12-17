import { View, eye, up, sunlight, panes, grain } from "./space.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> field:array<f32>;
@group(0) @binding(2) var<storage,read> occlusion:array<f32>;
@group(0) @binding(3) var<storage,read> flux:array<u32>;
fn caustic(p:vec2f)->f32 {
  let q=clamp(p/.08+vec2f(128,100),vec2f(0),vec2f(254.999,198.999));
  let i=i32(q.x)+256*i32(q.y);
  let f=fract(q);
  let a=mix(f32(flux[i]),f32(flux[i+1]),f.x);
  let b=mix(f32(flux[i+256]),f32(flux[i+257]),f.x);
  return mix(a,b,f.y)/5000.;
}
fn peg(i:i32)->vec3f {
  return array<vec3f,3>(vec3f(2.6,3.35,0),vec3f(-3.45,.85,.25),vec3f(-4.8,2.1,-2.6))[i];
}
fn radius(h:f32)->f32 {return select(.86,.53,h>3.);}
fn ao(i:i32,row:i32,u:f32)->f32 {
  let x=clamp(u*128.-.5,0.,126.999);
  let base=select(select(0,384,i==1),768,i==0)+row*128+i32(x);
  return mix(occlusion[base],occlusion[base+1],fract(x))/255.;
}
// The meridian used by demo/bake.py, revolved around y.
fn turned(p:vec3f,h:f32)->f32 {
  let r=length(p.xz);
  let q=vec2f(r-radius(h)+.08,abs(p.y-h*.5)-h*.5+.08);
  let cylinder=length(max(q,vec2f(0)))+min(max(q.x,q.y),0)-.08;
  let base=.046-length(vec2f(r-radius(h)-.002,p.y-.21));
  let neck=.033-length(vec2f(r-radius(h)-.002,p.y-h+.15));
  let ring=.031-length(vec2f(r-radius(h)+.2,p.y-h-.005));
  return max(max(cylinder,base),max(neck,ring));
}
fn pegNormal(p:vec3f,h:f32)->vec3f {
  let e=vec3f(.003,0,0);
  return normalize(vec3f(turned(p+e,h)-turned(p-e,h),turned(p+e.yxz,h)-turned(p-e.yxz,h),turned(p+e.zyx,h)-turned(p-e.zyx,h)));
}
fn shadePeg(p:vec3f,post:vec3f)->f32 {
  let d=p.xz-post.xz;
  let end=-sunlight().xz*(post.y-p.y)/sunlight().y;
  let along=clamp(dot(d,end)/max(.001,dot(end,end)),0.,1.);
  let penumbra=.06+.46*along;
  return smoothstep(radius(post.y)-penumbra,radius(post.y)+penumbra,length(d-along*end));
}
// Soft moving shadow: sample the particle field along a widening cone to
// the panes. Keep the nearest samples separate for indirect contact shade.
fn gelShadow(p:vec3f)->vec2f {
  var depth=0.;var contact=0.;
  for(var j=0;j<32;j++){
    let a=2.39996*f32(j);
    let h=(f32(j)+.5)*.094;
    let ray=p+sunlight()*(h/sunlight().y);
    let disk=vec2f(cos(a),sin(a))*(.16+.22*h);
    let q=vec3i(round((ray+vec3f(disk.x,0,disk.y))/.16))+vec3i(64,4,50);
    if(any(q<vec3i(0))||any(q>=vec3i(129,37,101))){continue;}
    let coverage=smoothstep(.1,3.5,field[q.x+129*(q.y+37*q.z)]);
    depth+=coverage*.18;
    contact+=coverage*exp(-4.*h)*.5;
  }
  return vec2f(exp(-1.85*depth),exp(-1.5*contact));
}
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let uv=(pixel.xy-view.size*.5)*vec2f(1,-1)/view.scale;
  let o=vec3f(uv.x,1,0)+up()*uv.y;
  var t=-o.y/.5;
  var id=-1;
  for(var i=0;i<3;i++){
    let c=peg(i);
    let dx=o.x-c.x;
    let rad=radius(c.y);
    if(abs(dx)>rad){continue;}
    let z=sqrt(max(0.,rad*rad-dx*dx));
    var hit=min((c.z+z-o.z)/eye().z,(c.y-o.y)/eye().y);
    let start=o-vec3f(c.x,0,c.z);
    for(var j=0;j<24;j++){
      if(hit<=t||o.z+eye().z*hit<c.z-z){break;}
      let step=turned(start+eye()*hit,c.y);
      if(step<.0004){t=hit;id=i;break;}
      hit-=step;
    }
  }
  let p=o+eye()*t;
  var n=vec3f(0,1,0);
  let wood=p.xz+vec2f(0,.19*p.x);
  let board=fract((wood.y+.6)/3.25);
  let seam=smoothstep(.0,.009,min(board,1-board));
  let pore=sin(wood.y*26.+sin(wood.x*.89)*1.7+sin(wood.y*4.));
  var albedo=(vec3f(.82,.565,.334)+1.27*grain(wood)+.045*sin(wood.y*2.5)-.044*pow(abs(pore),8.))*(.69+.31*seam);
  var ambient=1.;var visibility=1.;
  for(var i=0;i<3;i++){
    let c=peg(i);
    if(id!=i && c.y>p.y){visibility*=shadePeg(p,c);}
    if(id<0){ambient*=ao(i,0,(length(p.xz-c.xz)-radius(c.y)+.08)*.5);}
  }
  if(id>=0){
    let c=peg(id);
    let local=p-vec3f(c.x,0,c.z);
    n=pegNormal(local,c.y);
    let r=length(local.xz);
    let lid=local.y>c.y-.08 && r<radius(c.y)-.08;
    ambient=select(ao(id,1,local.y/c.y),ao(id,2,r/(radius(c.y)-.08)),lid);
    let paint=array<vec3f,3>(vec3f(.92,.29,.135),vec3f(.085,.37,.475),vec3f(.99,.56,.105))[id];
    let stripe=1.-smoothstep(.043,.053,abs(local.y-.325));
    albedo=mix(paint,vec3f(1.,.826,.57),stripe)+.52*grain(select(vec2f(local.y*2.,local.x),local.xz,lid));
  }
  let shade=gelShadow(p);
  let pool=panes(p,sunlight(),.22)*visibility;
  let falloff=1.-.43*smoothstep(-4.,9.,p.x);
  let sky=vec3f(.43,.50,.68)*(.76+.24*n.y)*(.35+.65*falloff);
  let sun=vec3f(1.03,.91,.72)*pool*falloff*saturate(dot(n,sunlight())*1.68);
  let green=vec3f(.045,.21,.055)*(1.-shade.x);
  var color=albedo*(sky*ambient*shade.y+sun*(shade.x+green)*(.35+.65*ambient));
  if(id<0){
    let power=caustic(p.xz);
    let focus=power*power/(8.+power*power);
    color*=.79+.21*shade.x;
    color+=vec3f(.68,.97,.13)*(albedo+.21)*focus*ambient*visibility;
  }
  // Broad sky through the window and warm bounce off the tabletop give
  // the shaded sides of the lacquered pegs a softer second light.
  if(id>=0){
    color+=albedo*(.18+.22*saturate(dot(n,normalize(vec3f(-1,1,1)))))*ambient;
    color+=vec3f(.092,.066,.05)*smoothstep(.4,.88,n.z)*ambient;
  }
  let reflected=reflect(-eye(),n);
  color+=panes(p,reflected,.26)*vec3f(.31,.29,.25)*ambient*shade.x;
  color+=vec3f(.13,.063,.026)*ambient*(1.-n.y)*smoothstep(0.,.45,p.y);
  return vec4f(color,t);
}
