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
  let edge = p.y+.62-.055*p.x;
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

// Transform the camera ray to the unit sphere of a long, rounded body.
// The shell coordinates and all face landmarks share these body-space axes.
const scales = vec3f(.94,.97,1.18);
const eyeX = .32;
const eyeY = .08;
fn coat(p:vec2f, behind:vec3f, limit:f32) -> vec3f {
  let count=u32(view.w);
  let c=cos(view.z);
  let s=sin(view.z);
  let origin=vec3f(c*p.x,p.y,s*p.x)/scales;
  let ray=vec3f(-s,0,c)/scales;
  let inv=1./dot(ray,ray);
  let centre=-dot(origin,ray)*inv;
  let closest=origin+centre*ray;
  let r2=dot(closest,closest);
  var col=behind;
  for(var i=0u;i<=count;i++) {
    let radius=shellOffset(vec3f(.89,0,0),vec3f(.24,0,0),i,count).x;
    if(r2>radius*radius){continue;}
    let depth=centre+sqrt((radius*radius-r2)*inv);
    if(depth<limit){continue;}
    let local=(origin+depth*ray)/radius;
    let g=normalize(local/scales);
    let n=vec3f(c*g.x+s*g.z,g.y,c*g.z-s*g.x);
    // A fixed oblique texture axis avoids lining up the root grid with screen
    // columns. Sixteen whole repeats around longitude; the warp is periodic.
    let axis=rotate(local.xy,.68);
    let uv=vec2f(atan2(axis.x,local.z+1e-7)*2.546479,asin(clamp(axis.y,-1.,1.))*2.55)
      + .036*sin(12.*local.yz+7.*local.zx);
    let height=f32(i)/view.w;
    let alpha=select(shellCoverage(strands,linearSampler,uv,i,count),1.,i==0u);
    let stripe=smoothstep(-.08,.08,cos(9.*local.z+.16*sin(local.y*13.)));
    let face=1.-smoothstep(.56,.63,length((local.xy-vec2f(0,.015))*vec2f(.92,1.22)));
    let front=smoothstep(.55,.7,local.z);
    let socket=length((vec2f(abs(local.x),local.y)-vec2f(eyeX,eyeY))*vec2f(1.,.82));
    let mask=front*max(face,1.-smoothstep(.19,.31,socket));
    let gold=mix(vec3f(.039,.017,.012),vec3f(1.,.43,.019),stripe);
    let yellow=mix(gold,vec3f(.074,.032,.019),mask);
    let diffuse=saturate(.34+.72*dot(n,sun));
    let rim=pow(max(0.,1.-n.z),2.)*(.15+1.9*diffuse);
    let sky=vec3f(.045,.084,.14)*saturate(n.y+.35);
    let light=yellow*(vec3f(.34,.22,.17)+vec3f(1.63,1.37,1.0)*diffuse)+sky;
    let fur=(light+vec3f(1.,.64,.25)*rim)*(.18+1.73*height);
    let trim=front*(1.-smoothstep(.13,.26,socket));
    // A short curved mouth and two copper patches stay on the same surface
    // through the turn. Carry the markings through the coat, not over the eyes.
    let cheek=length((vec2f(abs(local.x),local.y)-vec2f(.34,-.116))*vec2f(1.,1.85));
    let blush=vec3f(.31,.064,.025)*front*(1.-smoothstep(.035,.128,cheek));
    let mouthX=clamp(local.x,-.104,.104);
    let mouth=length(local.xy-vec2f(mouthX,3.7*mouthX*mouthX-.123));
    let smile=front*(1.-smoothstep(.013,.025,mouth));
    let strand=mix(fur+blush,vec3f(.007,.002,.004),smile);
    col=mix(col,strand,alpha*(1.-trim*smoothstep(.32,.72,height)));
  }
  return col;
}

// Return the nearer of two opaque details, storing camera depth in alpha.
fn bead(p:vec2f, centre:vec3f, radii:vec3f, prev:vec4f) -> vec4f {
  let q=(p-centre.xy)/radii.xy;
  if(dot(q,q)>1.){return prev;}
  let n=vec3f(q,sqrt(1.-dot(q,q)));
  let z=centre.z+radii.z*n.z;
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

// Matte tapered segments, with a warm edge on the side facing the sun.
fn leg(p:vec2f,a:vec3f,b:vec3f,width:vec2f,prev:vec4f) -> vec4f {
  let axis=b-a;
  let t=saturate(dot(p-a.xy,axis.xy)/max(1e-6,dot(axis.xy,axis.xy)));
  let point=a+axis*t;
  let r=mix(width.x,width.y,t);
  let q=(p-point.xy)/r;
  if(dot(q,q)>1.){return prev;}
  let n=vec3f(q,sqrt(1.-dot(q,q)));
  let z=point.z+r*n.z;
  if(z<prev.w){return prev;}
  let shade=.32+.68*saturate(dot(n,sun));
  return vec4f(vec3f(.068,.029,.018)*shade+vec3f(.12,.058,.014)*pow(shade,5.),z);
}

fn details(p:vec2f, background:vec3f) -> vec4f {
  var ground=background;
  var legs=vec4f(0,0,0,-2);
  for(var i=0u;i<6u;i++) {
    let side=select(-1.,1.,i<3u);
    let row=f32(i%3u)-1.;
    let hip=body(side*.34,-.61,row*.45);
    let knee=body(side*.46,-.84,row*.50);
    let ankle=body(side*.43,-1.00,row*.55);
    let toe=body(side*.48,-1.018,row*.60+.105);
    let q=(p-toe.xy-vec2f(0,-.06))*vec2f(6.,24.);
    ground*=1.-.89*exp(-dot(q,q));
    legs=leg(p,hip,knee,vec2f(.108,.087),legs);
    legs=leg(p,knee,ankle,vec2f(.087,.062),legs);
    legs=leg(p,ankle,toe,vec2f(.07,.054),legs);
  }
  var hit=select(vec4f(wings(p,ground),-2.),legs,legs.w> -2.);
  for(var side=-1.;side<=1.;side+=2.){
    let root=body(side*.24,.74,.51);
    let end=body(side*.48,1.27+.035*sin(seconds*3.+side),.63);
    let axis=end-root;
    let t=saturate(dot(p-root.xy,axis.xy)/dot(axis.xy,axis.xy));
    let stem=root+t*axis;
    let d=length(p-stem.xy);
    if(d<.027 && stem.z>hit.w){hit=vec4f(vec3f(.021,.012,.017)+.05*(1.-d/.027),stem.z);}
    hit=bead(p,end,vec3f(.062,.079,.062),hit);
    let socket=vec3f(side*eyeX,eyeY,sqrt(1.-eyeX*eyeX-eyeY*eyeY))*scales;
    let eye=body(socket.x,socket.y,socket.z);
    hit=bead(p,eye,vec3f(.126,.161,.094),hit);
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
