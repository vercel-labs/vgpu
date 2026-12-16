import { View, eye, up } from "../breakfast.wgsl";
@group(0) @binding(0) var<uniform> view: View;
fn hash(p: vec2f) -> f32 {
  var h = fract(p.xyx*vec3f(0.1031,0.1030,0.0973));
  h += dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
fn noise(p: vec2f) -> f32 {
  let a = floor(p);
  let t = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(hash(a),hash(a+vec2f(1,0)),t.x),mix(hash(a+vec2f(0,1)),hash(a+1),t.x),t.y);
}
fn crust(p: vec3f) -> vec3f {
  let layer = clamp(floor((p.y+0.045*p.z+0.063*sin(1.8*p.x)*sin(p.z))/1.6),0,3);
  let q = p.xz+0.32*sin(layer*3.93+vec2f(1,3));
  let h = p.y+0.045*p.z-0.8-layer*1.6+0.063*sin(p.x*1.8)*sin(p.z);
  let r = length(q)-8.94+0.15*sin(1.25*q.x+layer)*cos(q.y)+0.14*cos(0.7*q.y+layer);
  let d = vec2f(r,abs(h)-0.775)+0.49;
  return vec3f(length(max(d,vec2f(0)))+min(max(d.x,d.y),0)-0.49,h,layer);
}
fn butter(p: vec3f) -> f32 {
  let q = p.xz-vec2f(-3.7,-3.1);
  let radius = 0.32+0.18*view.melt;
  let d = abs(vec3f(dot(q,vec2f(0.93,0.37)),p.y+0.045*p.z-6.63+0.16*view.melt,dot(q,vec2f(-0.37,0.93))))-vec3f(1.53,0.19,1.22)-vec3f(0.38,0.33,0.38)*view.melt;
  return length(max(d,vec3f(0)))+min(max(d.x,max(d.y,d.z)),0)-radius;
}
fn map(p: vec3f) -> f32 { return min(crust(p).x,butter(p)); }
fn studio(xy: vec2f, p: vec3f) -> vec3f {
  let r = length(p.xz);
  let day = smoothstep(-9,12,-xy.x+0.38*xy.y);
  let grain = noise(p.xz*vec2f(0.29,0.51)+noise(p.xz*0.4));
  var c = mix(vec3f(0.26,0.126,0.079),vec3f(0.94,0.69,0.43),day)*(0.94+0.075*grain);
  c *= 0.55+0.45*smoothstep(12,19,length(p.xz-vec2f(3,1)));
  let sky = smoothstep(6,10,xy.y);
  c = mix(c, mix(vec3f(0.16,0.14,0.12),vec3f(1.18,1.03,0.79),day),sky);
  for (var i=0; i<12; i++) {
    let uv = xy-vec2f(39*hash(vec2f(f32(i),0))-19,6+5*hash(vec2f(1,f32(i))));
    c += vec3f(0.36,0.27,0.14)*(1-smoothstep(0.2,1.7,length(uv)));
  }
  let rim = exp(-0.6*(r-13)*(r-13));
  let porcelain = mix(vec3f(0.56,0.55,0.54),vec3f(1.06,1.01,0.91),day+0.22*rim);
  let shade = smoothstep(8.5,14.5,length(p.xz-vec2f(1,0.7)));
  let contact = 0.46+0.54*smoothstep(8.3,10.9,r);
  let plate = contact*porcelain*(0.56+0.44*shade)+0.16*exp(-45*(r-14.1)*(r-14.1));
  return mix(plate,c,smoothstep(14.35,14.55,r));
}
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let xy = (pixel.xy-0.5*view.size)*vec2f(1,-1)/view.scale;
  let origin = vec3f(xy.x,5.65,0)+xy.y*up();
  let ground = -origin.y/eye().y;
  var t = min(11.0,(7.95-origin.y)/eye().y);
  var p = origin+t*eye();
  for (var i=0; i<72; i++) {
    p = origin+t*eye();
    let d = map(p);
    if (d<0.002 || t<ground) { break; }
    t -= 0.86*d;
  }
  if (t<ground || map(p)>0.007) { return vec4f(studio(xy,origin+ground*eye()),ground); }
  let e = vec3f(0.009,0,0);
  let n = normalize(vec3f(map(p+e)-map(p-e),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
  let l = normalize(vec3f(-0.82,0.74,-0.43));
  let light = saturate(dot(n,l));
  let detail = crust(p);
  let uv = p.xz+vec2f(0,1.2*p.y)+detail.z*18;
  let fine = noise(uv*17);
  let pore = length(fract(uv*4.5)-0.5);
  let bubbles = (1-smoothstep(0.07,0.22,pore))*smoothstep(0.68,0.97,hash(floor(uv*4.5)));
  let spots = noise(uv*3.8);
  let mottle = noise(uv*0.66)*0.39+noise(uv*1.53)*0.23+spots*0.2+fine*0.18;
  let toast = smoothstep(0.41,0.78,abs(detail.y)+0.38*(mottle-0.5));
  let crumb = mix(vec3f(0.98,0.72,0.46),vec3f(1.1,0.89,0.62),mottle);
  let cooked = 0.48*smoothstep(4.4,8.9,length(p.xz))+0.57*mottle;
  let brown = mix(vec3f(0.49,0.135,0.024),vec3f(1.08,0.61,0.23),cooked);
  var color = mix(crumb,brown,toast)*(0.96+0.07*fine);
  color *= 1-0.19*bubbles;
  color *= 1-0.16*smoothstep(0.78,0.97,fine+0.12*spots);
  color *= 0.48+0.51*light+0.16*n.y+0.22*smoothstep(-5,8,-p.x);
  color *= 1-0.46*smoothstep(0.27,0.78,-detail.y);
  color *= 0.62+0.38*smoothstep(0,1.05,butter(p+0.4*l));
  let melt = butter(p)-view.melt*0.84-noise(p.xz*1.85)*0.42;
  color = mix(color,vec3f(1,0.82,0.33)+0.17*light,0.64*(1-smoothstep(0.27,0.43,melt)));
  color += vec3f(0.4,0.33,0.21)*exp(-850*(melt-0.21)*(melt-0.21));
  if (butter(p)<0.005) {
    color = vec3f(1.0,0.84,0.42)*(0.8+0.47*light)+vec3f(0.14,0.11,0.1)*n.y+0.72*pow(saturate(dot(n,normalize(eye()+l))),15.0);
  }
  return vec4f(color,t);
}
