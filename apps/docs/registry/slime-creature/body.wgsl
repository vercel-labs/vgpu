import { View, eye, up } from "./space.wgsl";
import { thicknessTranslucency, ThicknessTranslucencyParams } from "../thickness-translucency/thickness-translucency.wgsl";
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
  // Integrate occupancy along the view ray, stopping at opaque geometry.
  var thick=0.;
  for(var i=0;i<20;i++){
    let t=(f32(i)+.5)*.24;
    if(t-.12>v.t-back.a){break;}
    let q=(world-eye()*t)/.16+vec3f(64,4,50);
    thick+=clamp(v.t-back.a-t+.12,0.,.24)*smoothstep(.7,2.5,at(vec3i(round(q))));
  }
  let glow=thicknessTranslucency(n,-eye(),eye(),exp(-.83*thick),ThicknessTranslucencyParams(.2,3,1,.35));
  let offset=vec2f(-n.x,dot(n,up()))*view.scale*min(thick,.87);
  let transmitted=textureLoad(table,clamp(pixel+vec2i(offset),vec2i(0),vec2i(view.size)-1),0).rgb;
  let tint=exp(-vec3f(1.33,.32,1.48)*thick);
  let light=saturate(dot(n,normalize(vec3f(-.6,1,-.35))));
  var color=transmitted*tint*.89+vec3f(.008,.33,.18)+light*vec3f(.12,.36,.06);
  color+=glow*vec3f(.68,.42,.015)+vec3f(.12,.27,.014)*exp(-1.3*world.y);
  color*=.78+.22*smoothstep(0.,.5,world.y);
  color=mix(color,vec3f(1.,.98,.36),.48*exp(-1.35*thick));
  // Small air inclusions travel with individual material points.
  for(var i=0;i<16;i++){
    let d=world-air[i].xyz;
    let depth=dot(d,eye());
    if(depth<0 || depth>thick){continue;}
    let q=vec2f(d.x,dot(d,up()))/air[i].w;
    let dist=length(q);
    let rim=smoothstep(.62,.92,dist)*(1-smoothstep(.9,1.1,dist));
    let spot=1-smoothstep(.08,.36,length(q-vec2f(-.35,.44)));
    color+=exp(-.6*depth)*(.95*spot+rim*(.19-.52*q.y)-.135*(1-smoothstep(.6,.9,dist)));
  }
  // Reflections of the high window, mullion and narrow opposite softbox.
  let pane=vec2f(r.x+.59,r.z-.24);
  let window=(1-smoothstep(.12,.16,abs(pane.x)))*(1-smoothstep(.07,.095,abs(pane.y)))*smoothstep(.5,.68,r.y);
  let bar=smoothstep(.014,.035,abs(pane.x+.08));
  let strip=smoothstep(.982,.999,dot(r,normalize(vec3f(.92,.23,-.3))));
  color+=vec3f(1,.93,.77)*(.81*window*(.22+.78*bar)+.78*strip+.26*pow(edge,3));
  color+=vec3f(.21,.20,.09)*smoothstep(.42,.95,-r.z);
  return vec4f(color,10+v.t);
}
