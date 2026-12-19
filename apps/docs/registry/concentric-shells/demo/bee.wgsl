import { shellOffset, shellCoverage } from "../concentric-shells.wgsl";
@group(0) @binding(0) var strands: texture_3d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var<uniform> view: vec4f;
@group(0) @binding(3) var<uniform> seconds: f32;

const sun = vec3f(-0.72,0.68,0.14);
fn rotate(p: vec2f, a: f32) -> vec2f {
  return vec2f(cos(a)*p.x - sin(a)*p.y, sin(a)*p.x + cos(a)*p.y);
}
// model.py packs positions in units of 1/16384, normal + AO and local patch coordinates.
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
  @location(1) root: vec3f,
  @location(2) uv: vec2f,
  @location(3) ao: f32,
  // Both values are constant across a triangle; compatibility adapters require either.
  @location(4) @interpolate(flat, either) kind: i32,
  @location(5) @interpolate(flat, either) layer: u32,
}

fn faceSpace(p:vec3f) -> vec3f {
  let q=p-vec3f(0,.125,.63);
  let xz=rotate(q.xz,.58);
  return vec3f(xz.x,q.y,xz.y);
}

@vertex fn vs_main(@location(0) point:vec4i, @location(1) shade:vec4f,
                   @location(2) coords:vec2f, @builtin(instance_index) layer:u32) -> Vertex {
  let root=vec3f(point.xyz)/16384.;
  let kind=point.w;
  var n=normalize(shade.xyz);
  var p=root;
  if(kind==6){
    // Both wings hinge about the body axis; keep their roots fixed.
    let hinge=vec2f(sign(p.x)*.21,.31);
    let angle=.27*sign(p.x)*sin(39.*seconds);
    let xy=hinge+rotate(p.xy-hinge,angle);
    p=vec3f(xy,p.z);
    n=vec3f(rotate(n.xy,angle),n.z);
  } else if(layer>0u){
    let q=faceSpace(root);
    let muzzle=smoothstep(.26,.55,q.z);
    let lengthOfFur=select(.15,mix(.152,.015,muzzle),kind==0);
    p=shellOffset(root,n*lengthOfFur,layer,u32(view.w));
  }
  let xz=rotate(p.xz,-view.z);
  let normalXZ=rotate(n.xz,-view.z);
  let worldNormal=vec3f(normalXZ.x,n.y,normalXZ.y);
  let pos=vec2f(xz.x,p.y+.05*sin(3.*seconds)-.11);
  let clip=pos*min(view.y,view.x*.72)/(1.66*view.xy);
  return Vertex(vec4f(clip,.5-.21*xz.y,1.),worldNormal,root,coords,shade.w,kind,layer);
}

@fragment fn wing(vtx:Vertex) -> @location(0) vec4f {
  let uv=vtx.uv;
  let t=uv.x;
  let v=uv.y;
  let border=max(abs(v),abs(2.*t-1.));
  let vein=.18*sin(4.*t)-.15;
  let branch=abs(v-vein);
  let fork=abs(branch-1.6*max(0.,t-.32));
  let arc=abs(branch-2.8*max(0.,t-.64));
  let d=min(branch,min(fork,arc));
  let ink=1.-smoothstep(.006,.006+max(.008,fwidth(d)),d);
  let rim=smoothstep(.83,1.,border);
  let silk=mix(vec3f(.52,.83,.98),vec3f(1.2,.92,.72),.5+.5*sin(3.*v+5.*t));
  return vec4f(mix(silk+.38*rim,vec3f(.089,.039,.012),ink),.38+.38*rim+.24*ink);
}

fn eye(uv:vec2f,n:vec3f) -> vec3f {
  // One soft window reflection; its centre shifts across the curved lens on turns.
  let centre=vec2f(.28-.22*n.x,.34);
  let box=abs(uv-centre)-vec2f(.22,.25);
  let distanceToWindow=length(max(box,vec2f(0)))+min(max(box.x,box.y),0.)-.13;
  let gloss=1.-smoothstep(-.105,.13,distanceToWindow);
  let black=vec3f(.006,.004,.006)+vec3f(.018,.021,.027)*saturate(n.y+.12);
  return black+vec3f(.37,.336,.304)*gloss*smoothstep(.0,.55,n.z);
}

@fragment fn fs_main(v:Vertex) -> @location(0) vec4f {
  let n=normalize(v.normal);
  let diffuse=saturate(.34+.72*dot(n,sun));
  let ao=v.ao;
  let ambient=vec3f(.34,.22,.17)*ao;
  let direct=vec3f(1.63,1.37,1.)*diffuse;
  let sky=vec3f(.045,.084,.14)*saturate(n.y+.35)*ao;
  if(v.kind==3){return vec4f(eye(v.uv,n)*(.55+.45*ao),1);}
  if(v.kind==4){return vec4f(.009,.004,.006,1);}
  if(v.kind>=2){
    let tint=select(vec3f(.032,.013,.009),vec3f(1.,.47,.012),v.kind==5);
    return vec4f(tint*(ambient+direct)+sky*.45,1);
  }
  let head=v.kind==0;
  let face=faceSpace(v.root);
  let axis=rotate(v.root.yz-vec2f(-.105,-.57),.32);
  let stripe=smoothstep(-.09,.09,cos(axis.y*10.6+.25));
  let cheek=length((vec2f(abs(face.x),face.y)-vec2f(.456,-.278))*vec2f(1.,1.06));
  let blush=(1.-smoothstep(.048,.119,cheek))*smoothstep(.24,.44,face.z);
  let yellow=mix(vec3f(.036,.014,.009),vec3f(1.,.43,.019),select(stripe,1.,head));

  let rim=pow(1.-saturate(n.z),2.)*(.15+1.9*diffuse);
  let coatLight=yellow*(ambient+direct)+sky+vec3f(1.,.64,.25)*rim;
  // Compress the light range on the peach markings so both cheeks stay legible.
  let peach=vec3f(1.,.225,.12)*(.72+.34*diffuse);
  let light=mix(coatLight,peach,select(0.,.82*blush,head));
  // The face has close-cropped velvet. The rest is lit from dark roots to gold tips.
  let velvet=select(0.,smoothstep(.26,.54,face.z),head);
  let h=f32(v.layer)/view.w;
  let fur=light*mix(.23+1.64*h,.92+.32*h,velvet);
  if(v.layer==0u){return vec4f(fur,1);}
  let q=normalize(select(v.root-vec3f(0,-.105,-.57),face,head));
  let oblique=rotate(q.xy,.68);
  let uv=vec2f(atan2(oblique.x,q.z+1e-7)*2.546479,asin(clamp(oblique.y,-1.,1.))*2.55)
    + .036*sin(12.*q.yz+7.*q.zx);
  return vec4f(fur,shellCoverage(strands,linearSampler,uv,v.layer,u32(view.w)));
}
