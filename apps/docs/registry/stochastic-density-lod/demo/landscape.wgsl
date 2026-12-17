import { track, sunDirection, sunshine } from "./valley.wgsl";

struct View { aspect: f32, camera: f32, time: f32, focal: f32 }
@group(0) @binding(0) var<uniform> view: View;
struct V { @builtin(position) clip: vec4f, @location(0) film: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> V {
  let p = array(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3))[i];
  return V(vec4f(p,0,1), (p - vec2f(0,0.18)) * vec2f(view.aspect,1) / view.focal);
}

fn hash(p: vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(0.1031,0.103,0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn noise(p: vec2f) -> f32 {
  let a = floor(p);
  let w = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(hash(a), hash(a + vec2f(1,0)), w.x),
             mix(hash(a + vec2f(0,1)),hash(a + 1.0), w.x), w.y);
}
fn textureNoise(p: vec2f) -> f32 {
  return 0.55*noise(p) + 0.27*noise(p*2.13) + 0.13*noise(p*4.6) + 0.05*noise(p*9.7);
}
fn sky(p: vec2f) -> vec3f {
  let d = length(p - vec2f(0.43,0.21));
  let cloud = textureNoise(p * vec2f(3.4,19) + vec2f(0.02*view.time,7));
  var color = mix(vec3f(1,0.64,0.31), vec3f(0.32,0.52,0.68), smoothstep(0.04,0.58,p.y));
  color = mix(color, vec3f(1,0.78,0.57), smoothstep(0.48,0.78,cloud));
  color += vec3f(0.58,0.46,0.21)*exp(-4.4*d) + vec3f(1,0.76,0.44)*exp(-21.0*d);
  color = mix(color, vec3f(1,1,0.93), 1.0-smoothstep(0.047,0.052,d));
  // Successively nearer ridges pick up less scattered sunlight.
  for (var i = 0; i < 4; i++) {
    let k = f32(i);
    let ridge = textureNoise(vec2f(3.8*p.x + 11.0*k,4.6));
    let h = 0.145 - 0.052*k + 0.19*(ridge-0.5) + 0.02*sin(p.x*14.0+k);
    let stone = mix(vec3f(0.87,0.54,0.41),vec3f(0.23,0.22,0.30),k/3.0);
    let haze = vec3f(0.32,0.22,0.12) * (exp(-3.0*d)+smoothstep(0.0,0.14,h-p.y));
    color = mix(color,stone+haze,1.0-smoothstep(h-0.004,h+0.004,p.y));
  }
  return color;
}

fn ground(p: vec2f, z: f32) -> vec3f {
  let dirt = textureNoise(p * vec2f(5,3));
  let clods = noise(p*29.0);
  let edge = abs(p.x-track(p.y));
  let wheel = exp(-70.0 * pow(abs(edge-0.43),2.0));
  let road = vec3f(0.91,0.61,0.31) * (0.75 + 0.34*dirt + 0.22*clods - 0.23*wheel);
  let grass = mix(vec3f(0.26,0.19,0.09),vec3f(0.88,0.56,0.13),0.64*dirt + 0.36*clods);
  let normal = normalize(vec3f(0.35*(clods-0.5),1,0.55*(dirt-0.5)));
  let light = sunshine(p,view.time) * max(0.0,dot(normal,sunDirection()));
  let albedo = mix(road,grass,smoothstep(0.59,0.87,edge + 0.34*(dirt-0.5)));
  var color = albedo * (vec3f(0.71,0.62,0.6) + vec3f(1.65,1.41,0.88)*light);
  let shadow = length((p - vec2f(-14,39)) * vec2f(0.24,0.12));
  color *= 0.52 + 0.48*smoothstep(0.35,1.0,shadow);
  return mix(color,vec3f(1,0.69,0.36),smoothstep(7.0,53.0,z)*0.56);
}

// The distant mill is a camera-facing elevation in metres. Shade its tapered
// masonry as a cylinder, then layer the rotating wood and linen sails over it.
fn mill(p: vec2f, behind: vec3f) -> vec3f {
  var color = behind;
  let width = 2.36 - 0.105*p.y;
  let grain = noise(p*12.0);
  if (p.y >= 0.0 && p.y < 8.4 && abs(p.x) < width) {
    let x = p.x / width;
    let n = vec3f(x,0.105,-sqrt(max(0.0,1.0-x*x)));
    let diffuse = max(0.0,dot(n,sunDirection()));
    let plaster = vec3f(0.87,0.54,0.32) + 0.08*grain;
    color = plaster * (0.68+0.23*x + 1.35*diffuse) * (0.7+0.3*smoothstep(0.0,1.2,8.4-p.y));
    if ((abs(p.x+0.46)<0.48 && p.y<1.65) || (abs(p.x-0.6)<0.28 && abs(p.y-4.4)<0.55)) {
      color = vec3f(0.17,0.075,0.064) + 0.08*grain;
    }
  }
  if (p.y>8.25 && p.y<10.3-abs(p.x)*1.07) {
    color = mix(vec3f(0.22,0.073,0.067),vec3f(0.83,0.28,0.08),smoothstep(-0.4,1.8,p.x)) + 0.04*grain;
  }
  let hub = p - vec2f(0,7.8);
  let a = 0.52 + view.time*0.27;
  let blade = mat2x2f(cos(a),sin(a),-sin(a),cos(a))*hub;
  let q = select(blade,vec2f(blade.y,-blade.x),abs(blade.y)>abs(blade.x))*sign(select(blade.x,blade.y,abs(blade.y)>abs(blade.x)));
  let beam = vec3f(0.20,0.084,0.05);
  if (q.x>1.55 && q.x<6.7 && q.y>0.0 && q.y<0.59+0.083*q.x) {
    color = mix(vec3f(1,0.79,0.48),beam,0.48*step(0.88,fract(q.x*2.4))) + 0.08*grain;
  }
  if ((q.x<7.0 && abs(q.y)<0.108) || length(hub)<0.4) { color = beam; }
  return color;
}

@fragment fn fs_main(v: V) -> @location(0) vec4f {
  let ray = v.film;
  let depth = 2.65 / max(0.001,-ray.y);
  var color = sky(ray);
  if (depth < 51.0-view.camera) { color = ground(vec2f(ray.x*depth,depth+view.camera),depth); }
  let p = ray*(43.0-view.camera) + vec2f(12,2.65);
  // Tall cypresses along the ridge, broken up by clusters of foliage.
  for (var i=0; i<8; i++) {
    let x = array(-15.0,-12.8,-9.8,-8.3,5.4,7.1,19.7,21.4)[i];
    let size = 4.0+3.3*hash(vec2f(x,1));
    let t = p.y/size;
    if (abs(p.x-x)<1.35 && t>0.0 && t<1.0) {
      let leaves = textureNoise(p*3.0);
      let u = (p.x-x)/(0.25+0.79*sin(3.14*pow(t,0.65)));
      if (abs(u)<0.58+0.55*leaves) {
        color = mix(vec3f(0.12,0.12,0.14),vec3f(0.58,0.48,0.19),smoothstep(0.15,1.26,u+leaves*0.6));
      }
    }
  }
  if (abs(p.x)<7.4 && p.y>0.0 && p.y<15.2) { color = mill(p,color); }
  let glow = exp(-3.6*length(ray-vec2f(0.43,0.21)));
  return vec4f(color + vec3f(0.22,0.12,0.05)*glow,1);
}
