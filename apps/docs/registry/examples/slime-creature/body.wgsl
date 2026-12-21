import { View, eye, up, panes, sunlight, grain } from "./space.wgsl";
import { thicknessTranslucency, ThicknessTranslucencyParams } from "../../thickness-translucency/thickness-translucency.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> vertices: array<vec4f>;
@group(0) @binding(2) var<storage,read> field: array<f32>;
@group(0) @binding(4) var<storage,read> air:array<vec4f>;
@group(0) @binding(3) var table: texture_2d<f32>;
fn at(q: vec3i) -> f32 {
  let p = clamp(q,vec3i(0),vec3i(128,36,100));
  return field[p.x+129*(p.y+37*p.z)];
}
fn outward(q: vec3i) -> vec3f {
  let x = vec3i(1,0,0);
  let y = vec3i(0,1,0);
  let z = vec3i(0,0,1);
  return vec3f(at(q-x)-at(q+x),at(q-y)-at(q+y),at(q-z)-at(q+z));
}
fn sampleField(q:vec3f)->f32 {
  let p=vec3i(floor(q));let f=fract(q);
  let x=vec3i(1,0,0);let y=vec3i(0,1,0);let z=vec3i(0,0,1);
  let near=mix(mix(at(p),at(p+x),f.x),mix(at(p+y),at(p+x+y),f.x),f.y);
  let far=mix(mix(at(p+z),at(p+x+z),f.x),mix(at(p+y+z),at(p+x+y+z),f.x),f.y);
  return mix(near,far,f.z);
}
fn background(pixel:vec2f,t:f32,fallback:vec3f)->vec3f {
  let sample=textureLoad(table,clamp(vec2i(pixel),vec2i(0),vec2i(view.size)-1),0);
  return select(sample.rgb,fallback,sample.a>=t);
}
struct Vertex { @builtin(position) clip: vec4f, @location(0) n: vec3f, @location(1) t: f32 }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let q = vertices[i].xyz;
  let p = (q-vec3f(64,4,50))*0.16-vec3f(0,1,0);
  let n = mix(outward(vec3i(q)),outward(vec3i(ceil(q))),dot(fract(q),vec3f(1)));
  let t = dot(p,eye());
  return Vertex(vec4f(2*view.scale*vec2f(p.x,dot(p,up()))/view.size,0.5-0.025*t,1),n,t);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let pixel = vec2i(v.clip.xy);
  let back = textureLoad(table,pixel,0);
  if (back.a>v.t) { discard; }
  let n = normalize(v.n+vec3f(0.00001));
  let r=reflect(-eye(),n);
  let edge=1-saturate(dot(n,eye()));
  let uv=(v.clip.xy-view.size*.5)*vec2f(1,-1)/view.scale;
  let world=vec3f(uv.x,1,0)+uv.y*up()+v.t*eye();
  // Trace the bent ray through the same isosurface used for meshing.
  let inside=refract(-eye(),n,1./1.35);
  let start=world/.16+vec3f(64,4,50);
  var thick=0.;
  var prev=1.68;
  for(var i=1;i<=32;i++){
    let t=f32(i)*.16;
    let density=sampleField(start+inside*f32(i));
    let p=world+inside*t;
    if(p.y<0.){thick=min(t,world.y/max(.001,-inside.y));break;}
    if(density<1.68 && i>1){
      thick=t-.16+.16*saturate((prev-1.68)/max(.001,prev-density));break;
    }
    prev=density;thick=t;
  }
  let exitPoint=world+inside*thick;
  let qExit=start+inside*thick/.16;
  let e=vec3f(.9,0,0);
  let outwardExit=normalize(vec3f(sampleField(qExit-e)-sampleField(qExit+e),sampleField(qExit-e.yxz)-sampleField(qExit+e.yxz),sampleField(qExit-e.zyx)-sampleField(qExit+e.zyx))+1e-5);
  let exitRay=refract(inside,-outwardExit,1.35);
  let outgoing=select(reflect(inside,outwardExit),exitRay,dot(exitRay,exitRay)>0.);
  // Continue from the exit to the projected tabletop. Limit travel on
  // grazing rays: the off-screen room isn't present in the opaque pass.
  let travel=min(2.2,max(0.,exitPoint.y)/max(.16,-outgoing.y));
  let ray=exitPoint-world+outgoing*travel;
  var bend=vec2f(ray.x,-dot(ray,up()));
  var inclusions=0.;
  for(var i=0;i<16;i++){
    let delta=air[i].xyz-world;
    let depth=dot(delta,inside);
    if(depth<0 || depth>thick){continue;}
    let radial=(inside*depth-delta)/air[i].w;
    let d=length(radial);
    if(d>=1.){continue;}
    let normal=radial-inside*sqrt(max(0.,1.-d*d));
    let airRay=refract(inside,normal,1.35);
    // At the critical angle the cavity acts as a mirror. Otherwise the
    // second intersection with the sphere gives the return to gel.
    var bubbleRay=reflect(inside,normal);
    if(dot(airRay,airRay)>0.){
      let farNormal=normal-2.*dot(normal,airRay)*airRay;
      bubbleRay=refract(airRay,-farNormal,1./1.35);
    }
    let offset=bubbleRay-inside;
    let fade=exp(-.48*depth);
    bend+=vec2f(offset.x,-dot(offset,up()))*min(thick-depth,.94)*fade;
    let rim=smoothstep(.61,.79,d)*(1.-smoothstep(.91,1.,d));
    let glint=smoothstep(.78,.96,dot(reflect(inside,normal),sunlight()));
    inclusions+=fade*(glint+rim*(.26-.54*normal.y)-.16*(1.-d));
  }
  // Projected travel grows with depth. Dispersion splits the same path
  // slightly across the spectrum, without fetching foreground geometry.
  let offset=bend*view.scale;
  let red=background(v.clip.xy+offset*.982,v.t,back.rgb);
  let green=background(v.clip.xy+offset,v.t,back.rgb);
  let blue=background(v.clip.xy+offset*1.018,v.t,back.rgb);
  let through=vec3f(red.r,green.g,blue.b)*exp(-vec3f(.24,.032,.32)*thick);
  let sun=panes(world,sunlight(),.35);
  let diffuse=saturate(dot(n,sunlight()));
  let glow=thicknessTranslucency(n,sunlight(),eye(),exp(-.68*thick),ThicknessTranslucencyParams(.23,2,1.25,.64));
  let scatter=vec3f(.003,.24,.105)+vec3f(.14,.26,.025)*diffuse*sun;
  // Recover the wood's high frequencies before the contact AO and shadow
  // wash them out. Sample the same plank at the refracted screen location.
  let sampleUV=uv+bend*vec2f(1,-1);
  let sampleOrigin=vec3f(sampleUV.x,1,0)+up()*sampleUV.y;
  let floorHit=sampleOrigin-eye()*(sampleOrigin.y/eye().y);
  let plank=grain(floorHit.xz+vec2f(0,.19*floorHit.x));
  let hit=textureLoad(table,clamp(pixel+vec2i(offset),vec2i(0),vec2i(view.size)-1),0);
  let woodWeight=(1.-smoothstep(.01,.06,abs(hit.a+sampleOrigin.y/eye().y)))*smoothstep(.35,2.1,thick);
  let detail=vec3f(.57,1.,.42)*woodWeight*(.089+1.26*plank);
  var color=through+detail+scatter*(1.-exp(-1.7*thick));
  color+=glow*vec3f(.65,.63,.05)*(.25+.75*sun)+vec3f(.045,.15,.018)*exp(-1.6*world.y);
  // Grazing paths receive a thin sunlit rim even where the bent ray
  // continues deep into the body. Keep the lower meniscus luminous.
  let rim=smoothstep(.28,.96,edge);
  color+=vec3f(.43,.49,.018)*(.42+.58*sun)*(rim+.5*exp(-2.3*world.y));
  color+=inclusions;
  let fresnel=.022+.978*pow(edge,5.);
  let window=panes(world,r,.13);
  let room=mix(vec3f(.43,.33,.17),vec3f(.64,.77,.92),smoothstep(-.5,.65,r.y));
  let key=pow(saturate(dot(r,sunlight())),155.);
  color=mix(color,room,fresnel)+vec3f(1,.94,.79)*(window*(.34+1.42*fresnel)+key*1.3);
  return vec4f(color,10+v.t);
}
