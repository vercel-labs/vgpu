import { shellOffset, shellCoverage } from "../concentric-shells.wgsl";
import { pcgHash2d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var strands: texture_3d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<uniform> view: vec4f;
@group(0) @binding(3) var<uniform> seconds: f32;

const sun = vec3f(-0.72,0.68,0.14);
fn rotate(p: vec2f, a: f32) -> vec2f {
  return vec2f(cos(a)*p.x - sin(a)*p.y, sin(a)*p.x + cos(a)*p.y);
}
fn hash(p:vec2f) -> f32 {
  return pcgHashToUnit(pcgHash2d(vec2u(vec2i(p)))[0]);
}
fn noise(p:vec2f) -> f32 {
  let i = floor(p);
  let u = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(hash(i),hash(i+vec2f(1,0)),u.x),mix(hash(i+vec2f(0,1)),hash(i+1),u.x),u.y);
}

// A shallow-focus garden behind the cut edge of a cedar rail.
fn garden(p:vec2f) -> vec3f {
  let sunward = exp(-0.3*dot(p+vec2f(1.7,-1.6),p+vec2f(1.7,-1.6)));
  let foliage = noise(p*1.8+9) + .45*noise(p*4.5) + .13*noise(p*11);
  var col = mix(vec3f(.014,.077,.085),vec3f(.32,.51,.12),smoothstep(.4,1.32,foliage));
  col = mix(col,vec3f(.53,.82,.84),smoothstep(.64,2.25,p.y+.55*foliage));
  for(var i=0; i<3; i++) {
    let q = p*(2.0+f32(i)) + f32(i)*14.1 + seconds*.018;
    let id = floor(q);
    let d = length(fract(q)-.5);
    let light = hash(id);
    col += vec3f(1,.82,.4)*smoothstep(.71,1.,light)*(1.-smoothstep(.12,.36,d))*.46;
  }
  col += vec3f(1.1,.72,.25)*sunward;
  let edge = p.y+.67-.055*p.x;
  if(edge<.05){
    let uv=vec2f(p.x,edge*7.);
    let rings=uv.y+.38*noise(uv)+.13*noise(uv*3.);
    let wood=vec2f(uv.x*3.,rings*12.);
    let grain = .42*noise(wood)+.36*noise(wood*vec2f(6,3))+.22*hash(floor(wood*9.));
    let occlusion = exp(-1.9*p.x*p.x-23.*(edge+.39)*(edge+.39));
    let shadow = exp(-1.35*pow(abs(p.x-.53),4.)-13.*pow(abs(edge+.47),2.));
    let rail=mix(vec3f(.25,.074,.025),vec3f(1.23,.68,.27),grain)*(1.-.8*shadow)*(1.-.93*occlusion);
    col=mix(col,rail,1.-smoothstep(-.05,.05,edge));
  }
  return col;
}

// Intersect the near face of each concentric sphere, compositing from base to tips.
// Rotating the normal back into body space keeps the same strand rooted to the bee.
fn coat(p:vec2f, behind:vec3f, limit:f32) -> vec3f {
  let count=u32(view.w);
  let r2=dot(p,p);
  var col=behind;
  for(var i=0u;i<=count;i++) {
    let radius=shellOffset(vec3f(.89,0,0),vec3f(.24,0,0),i,count).x;
    if(r2>radius*radius){continue;}
    let depth=sqrt(radius*radius-r2);
    if(depth<limit){continue;}
    let n=vec3f(p,depth)/radius;
    let local=rotate(n.xz,view.z);
    let uv=vec2f(atan2(local.x,local.y+1e-7)*2.546479,asin(clamp(n.y,-1.,1.))*2.55);
    let height=f32(i)/view.w;
    let alpha=select(shellCoverage(strands,linearSampler,uv,i,count),1.,i==0u);
    let stripe=smoothstep(-.08,.08,cos(9.*local.y+.18*sin(uv.y*8.)));
    let yellow=mix(vec3f(.039,.017,.012),vec3f(1.,.43,.019),stripe);
    let diffuse=saturate(.34+.72*dot(n,sun));
    let rim=pow(1.-n.z,2.)*(.15+1.9*diffuse);
    let sky=vec3f(.045,.084,.14)*saturate(n.y+.35);
    let light=yellow*(vec3f(.34,.22,.17)+vec3f(1.63,1.37,1.0)*diffuse)+sky;
    let fur=(light+vec3f(1.,.64,.25)*rim)*(.18+1.73*height);
    col=mix(col,fur,alpha);
  }
  return col;
}

// Return the nearer of two opaque details, storing camera depth in alpha.
fn bead(p:vec2f, centre:vec3f, radius:f32, prev:vec4f) -> vec4f {
  let q=(p-centre.xy)/radius;
  if(dot(q,q)>1.){return prev;}
  let n=vec3f(q,sqrt(1.-dot(q,q)));
  let z=centre.z+radius*n.z;
  if(z<prev.w){return prev;}
  let glint=pow(saturate(dot(n,normalize(vec3f(-.42,.54,1)))),110.);
  let fleck=pow(saturate(dot(n,normalize(vec3f(.35,.27,1)))),260.);
  let reflected=vec3f(.15,.25,.34)*smoothstep(.24,.78,n.y);
  let obsidian=vec3f(.014,.007,.012)+reflected+vec3f(.65,.32,.12)*pow(1.-n.z,3.);
  return vec4f(obsidian+2.*glint+.83*fleck,z);
}
fn body(x:f32,y:f32,z:f32) -> vec3f {
  let v=rotate(vec2f(x,z),-view.z);
  return vec3f(v.x,y,v.y);
}
// Thin, translucent wings. Project a tapered membrane along each wing axis.
fn wings(p:vec2f, background:vec3f) -> vec3f {
  var col=background;
  for(var side=-1.;side<=1.;side+=2.) {
    let base=body(side*.24,.54,-.46);
    let tip=body(side*.96,1.26+.075*sin(5.*seconds),-1.27);
    let a=tip.xy-base.xy;
    let q=p-base.xy;
    let t=dot(q,a)/dot(a,a);
    let v=dot(q,normalize(vec2f(-a.y,a.x)));
    let width=.25*(.57+t);
    let d=length(vec2f(2.*t-1.,v/max(.05,width)));
    if(d<1.) {
      let vein=abs(v-.09*sin(t*3.14));
      let silk=mix(vec3f(.52,.83,.98),vec3f(1.2,.92,.72),.5+.5*sin(17.*v+5.*t));
      let gloss=.36*pow(saturate(d),5.)+.18*(1.-smoothstep(.0,.012,vein));
      col=mix(col,silk,.42+gloss)+.38*smoothstep(.93,1.,d);
    }
  }
  return col;
}

fn details(p:vec2f, background:vec3f) -> vec4f {
  var ground=background;
  for(var i=0u;i<4u;i++) {
    let foot=body(select(-.44,.44,i<2u),-1.12,select(-.4,.4,i%2u==0u));
    let q=(p-foot.xy)*vec2f(4.6,18.);
    ground*=1.-.85*exp(-dot(q,q));
  }
  var hit=vec4f(wings(p,ground),-2.);
  for(var side=-1.;side<=1.;side+=2.){
    let root=body(side*.24,.74,.51);
    let end=body(side*.48,1.27+.035*sin(seconds*3.+side),.63);
    let axis=end-root;
    let t=saturate(dot(p-root.xy,axis.xy)/dot(axis.xy,axis.xy));
    let stem=root+t*axis;
    let d=length(p-stem.xy);
    if(d<.027 && stem.z>hit.w){hit=vec4f(vec3f(.021,.012,.017)+.05*(1.-d/.027),stem.z);}
    hit=bead(p,end,.079,hit);
    hit=bead(p,body(side*.39,.06,.96),.18,hit);
    hit=bead(p,body(side*.44,-.96,.4),.166,hit);
    hit=bead(p,body(side*.44,-.96,-.4),.166,hit);
  }
  return hit;
}

@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let p=(pixel.xy-.5*view.xy)*vec2f(2.97,-2.97)/min(view.y,view.x*.93)+vec2f(0,.14);
  let scene=details(p,garden(p));
  var col=coat(p,scene.rgb,scene.w);
  col*=1.-.27*dot(pixel.xy/view.xy-.5,pixel.xy/view.xy-.5);
  return vec4f(pow(max(col,vec3f(0)),vec3f(1./2.2)),1);
}
