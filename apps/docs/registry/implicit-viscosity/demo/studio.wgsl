import { Camera, eye, up, custard, dish } from "./dessert.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;

fn grain(p: vec2f) -> f32 {
  let h = fract(vec3f(p.xyx)*vec3f(0.1031,0.0973,0.11369));
  let q = h + dot(h,h.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
fn studio(xy: vec2f, p: vec3f) -> vec3f {
  let r = length(p.xz-vec2f(0.5,0.12));
  let rings = p.z*8+1.6*sin(p.x*0.47+sin(p.z))+0.6*sin(p.x*1.3+p.z*3);
  let wood = 0.85+0.12*sin(rings)+0.065*sin(rings*4)+0.08*grain(floor(p.xz*vec2f(2,35)));
  let day = smoothstep(-16,12,-xy.x+xy.y);
  var c = vec3f(0.52,0.235,0.102)*wood*(0.35+0.54*day);
  c *= 0.21+0.79*smoothstep(5.9,8.6,r);
  c *= 0.44+0.56*smoothstep(5.7,6.95,length(p.xz));
  // Out-of-focus greenery and sunlit glass behind the table.
  let window = 0.5+0.5*cos(xy.x*0.58+1.2*sin(xy.y*0.63));
  var sky = mix(vec3f(0.036,0.048,0.028),vec3f(0.45,0.43,0.21),window*day);
  sky += vec3f(0.26,0.17,0.08)*smoothstep(4.8,10,xy.y)*(0.35+day);
  for (var k=0; k<42; k++) {
    let s = vec2f(f32(k),7);
    let b = vec2f(36*grain(s)-18,5+grain(s+2)*7);
    let radius = 0.16+0.62*grain(s+6);
    sky += vec3f(0.7,0.55,0.3)*(1-smoothstep(radius-0.18,radius+0.15,length(xy-b)))*grain(s+9);
  }
  return mix(c,sky,smoothstep(3.9,5.6,xy.y+0.05*xy.x));
}
fn plate(p: vec3f) -> f32 {
  let r = length(p.xz);
  let y = p.y-dish(r);
  let q = vec2f(r-7.02,abs(y+0.16)-0.16)+0.11;
  return min(max(q.x,q.y),0.0)+length(max(q,vec2f(0)))-0.11;
}
fn scene(p: vec3f) -> f32 { return min(plate(p),custard(p)); }
fn porcelain(p: vec3f, ray: vec3f) -> vec3f {
  let r = length(p.xz);
  let brush = 0.9+0.06*sin(r*24)+0.035*sin(r*46);
  let fleck = grain(floor(p.xz*17));
  let rim = smoothstep(6.81,6.86,r)+0.9*(1-smoothstep(0.018,0.04,abs(r-6.45)));
  var glaze = mix(vec3f(0.032,0.22,0.23)*brush,vec3f(0.85,0.5,0.16),rim);
  glaze *= 0.93+0.14*fleck-0.42*step(0.978,fleck);
  let window = smoothstep(0.66,0.72,-ray.z)*smoothstep(0.1,0.24,ray.y);
  let reflected = exp(-0.18*pow(abs(p.x+2+ray.x*5),2.0));
  let shade = smoothstep(3.1,5.4,length(p.xz-vec2f(1.1,0.36)));
  let ao = 0.4+0.6*smoothstep(3.55,4.45,r);
  return (glaze*(0.46+0.54*shade)+vec3f(0.96,0.94,0.81)*window*(0.05+0.25*reflected))*ao;
}
fn vanilla(p: vec3f, n: vec3f, ray: vec3f) -> vec3f {
  let key = normalize(vec3f(-0.8,0.95,0.33));
  let light = clamp(0.58+0.52*dot(n,key),0.0,1.0);
  let scatter = smoothstep(2.3,4.38,p.y);
  let cream = mix(vec3f(0.66,0.32,0.1),vec3f(1.14,0.91,0.56),light);
  let flecks = grain(floor((p.xy+vec2f(0.2,0.75)*p.z)*18));
  let beans = 1-0.42*step(0.995,flecks);
  let soft = smoothstep(0.45,0.92,-ray.x)*smoothstep(-0.2,0.35,ray.y);
  let reflection = pow(saturate(dot(ray,normalize(vec3f(-0.62,0.5,0.66)))),28.0);
  let rim = pow(1-saturate(dot(n,eye())),3.0);
  var c = cream*(0.74+0.16*light+0.09*scatter)*beans;
  c += vec3f(1,0.88,0.64)*(0.25*reflection+0.24*soft+0.18*rim);
  c += vec3f(0.04,0.12,0.11)*smoothstep(0.1,0.9,n.x);
  return c*(0.54+0.46*smoothstep(0,0.82,p.y));
}
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let xy = (pixel.xy-camera.size*0.5)*vec2f(1,-1)/camera.scale+vec2f(0,5.55);
  let origin = vec3f(xy.x-sign(xy.x)*camera.center,0,0)+xy.y*up();
  let table = (-0.71-origin.y)/eye().y;
  var t = 9.0;
  for (var i=0; i<92; i++) {
    let p = origin+t*eye();
    let distance = scene(p);
    if (distance<0.003) {
      let e = vec3f(0.006,0,0);
      let n = normalize(vec3f(scene(p+e)-scene(p-e),scene(p+e.yxy)-scene(p-e.yxy),scene(p+e.yzx)-scene(p-e.yzx)));
      let ray = reflect(-eye(),n);
      if (plate(p)<custard(p)) { return vec4f(porcelain(p,ray)*(0.53+0.47*max(0.0,n.y)),t); }
      return vec4f(vanilla(p,n,ray),t);
    }
    t -= distance*0.68;
    if (t<table || t< -8) { break; }
  }
  return vec4f(studio(xy,origin+eye()*table),table);
}
