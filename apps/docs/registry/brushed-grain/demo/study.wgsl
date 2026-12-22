import { brushedGrainFrequency, brushedGrainLinear, brushedGrainCircular } from "../brushed-grain.wgsl";

struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

// A narrow strip of the unlit signal below each sample makes the mapping
// visible independently of the moving softbox and the machined bevels.
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let portrait = view.size.x < view.size.y;
  let extent = select(vec2f(4.75,2.72),vec2f(2.55,5.22),portrait);
  let pixel = max(extent.x/view.size.x,extent.y/view.size.y);
  let uv = (frag.xy-0.5*view.size)*pixel;
  let circular = select(uv.x,uv.y,portrait)>0.0;
  let offset = select(vec2f(1.13,0),vec2f(0,1.28),portrait);
  let p = uv-select(-offset,offset,circular)+vec2f(0,0.18);
  let strip = abs(p.y-1.19)<0.105 && abs(p.x)<1.0;
  let q = vec3f(p.x,select(p.y,p.y-1.52,strip),0);
  let frequency = brushedGrainFrequency(max(2.0,192.0*pixel/0.42));
  let across = p/max(length(p),1.0/frequency.x);
  var grain = brushedGrainLinear(q,vec2f(1,0),frequency,27u);
  if (circular) { grain = brushedGrainCircular(q,frequency,27u); }
  if (strip) { return vec4f(vec3f(0.48+0.49*grain.w),1); }

  let corner = abs(p)-vec2f(0.84);
  let square = length(max(corner,vec2f(0)))+min(0.0,max(corner.x,corner.y))-0.16;
  let d = select(square,length(p)-1.0,circular);
  let background = vec3f(0.051,0.06,0.074)+0.061*exp(-0.72*dot(uv,uv));
  let angle = 0.37+0.46*sin(view.time*0.64);
  let lamp = vec2f(cos(angle),sin(angle));
  let slope = dot(grain.xy,lamp);
  let glint = select(dot(p,lamp),dot(across,lamp),circular)+0.014*slope;
  let band = pow(abs(cos(3.14159*glint)),6.0);
  let sheen = 0.46+0.36*band+0.12*dot(p,lamp)+0.11*grain.w+0.022*slope;
  var steel = vec3f(0.94,0.97,1.0)*sheen;
  let bevel = 0.48+0.47*cos(4.1*dot(p,lamp)+d*80.0);
  steel = mix(steel,vec3f(bevel),smoothstep(-0.047,-0.04,d));
  let coverage = 1.0-smoothstep(-pixel*0.5,pixel*0.5,d);
  return vec4f(mix(background,steel,coverage),1);
}
