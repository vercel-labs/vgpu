import { stochasticDensityKeep } from "../stochastic-density-lod.wgsl";
import { pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { track, sunshine, sunDirection } from "./valley.wgsl";

struct View { aspect: f32, camera: f32, time: f32, focal: f32, fade: f32, columns: f32, near: f32, far: f32 }
@group(0) @binding(0) var<uniform> view: View;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) light: vec4f,
  @location(2) variation: vec2f,
}

@vertex fn vs_main(@builtin(vertex_index) i: u32, @location(0) plant: f32) -> Vertex {
  let id = u32(plant);
  let z = 2.5 + floor(plant/view.columns)*0.4;
  let d = z-view.camera;
  let weight = select(1.0,stochasticDensityKeep(id,d,view.near,view.far),view.fade>0.0);
  let bits = pcgHash3d(vec3u(id,71u,39u));
  let r = vec3f(pcgHashToUnit(bits.x),pcgHashToUnit(bits.y),pcgHashToUnit(bits.z));
  let depth = z+0.39*r.y;
  let x = ((plant%view.columns+r.x)/view.columns-0.5) * min(49.0,depth*2.35);
  let root = vec2f(x+sign(x-track(depth))*(0.49+0.50*r.z),depth);
  let corner = array(vec2f(-1,0),vec2f(1,0),vec2f(-1,1),vec2f(-1,1),vec2f(1,0),vec2f(1,1))[i%6u];
  let gust = sin(1.3*x+0.82*z-1.9*view.time) + 0.45*sin(z*2.2+view.time*2.9+r.x);
  let height = 0.51+0.68*r.z;
  let bend = (0.1*gust + 0.24*(r.x-0.5))*height;
  let y = corner.y;
  var world = vec3f(root.x+corner.x*0.108*height+bend*y, y*height, root.y);
  // Project a broad, soft footprint away from the sun before drawing each ear.
  if (i<6u) {
    let sun = sunDirection();
    let shadow = root - sun.xz*(1.12*y*height) + vec2f(corner.x*0.19,0);
    world = vec3f(shadow.x,0,shadow.y);
  }
  let w = max(0.05,world.z-view.camera);
  let clip = vec4f(world.x*view.focal/view.aspect,(world.y-2.65)*view.focal+0.18*w,0.5*w,w);
  let light = vec4f(sunshine(root,view.time),smoothstep(4.0,37.0,d),weight,select(0.0,1.0,i<6u));
  return Vertex(clip,corner,light,r.xz);
}

@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let y = v.uv.y;
  let x = v.uv.x + 0.27*sin(y*3.14159);
  let aa = max(0.018,fwidth(x)*0.62);
  if (v.light.w>0.5) {
    let penumbra = (1.0-smoothstep(0.0,1.0,abs(v.uv.x)))*(1.0-smoothstep(0.25,1.0,y));
    return vec4f(0.12,0.065,0.07,0.17*penumbra*v.light.z*v.light.x);
  }
  // A curled flag leaf and a stem below paired ranks of backlit grains.
  let t = clamp((y-0.58)/0.4,0.0,1.0);
  let leafT = clamp((y-0.16)/0.44,0.0,1.0);
  let leaf = abs(x-0.83*leafT) - 0.19*sin(3.14159*leafT);
  let stem = abs(x)-0.072*(1.0-y);
  let rank = 7.0*t - 0.68*abs(x) + 0.32*sign(x);
  let rib = 0.5+0.5*cos(6.28318*rank);
  let width = (0.19+0.13*rib)*sqrt(max(0.0,4.0*t*(1.0-t)));
  let head = max(abs(x)-width,abs(y-0.78)*5.0-1.0);
  let shape = min(min(stem,head),max(leaf,abs(y-0.38)*4.55-1.0));
  var coverage = 1.0-smoothstep(-aa,aa,shape);
  let nx = clamp(x/max(0.1,width),-1.0,1.0);
  let n = normalize(vec3f(nx,0.3+0.45*rib,-sqrt(max(0.0,1.0-nx*nx))));
  let rim = pow(1.0-abs(n.z),2.0);
  let sun = sunDirection();
  let direct = max(0.0,dot(n,sun)) + 0.65*rim + 0.41*rib;
  let straw = mix(vec3f(0.53,0.24,0.052),vec3f(1.0,0.70,0.23),v.variation.x);
  let grain = straw * (0.40 + 0.68*v.light.x) + vec3f(0.55,0.40,0.18)*direct*v.light.x;
  let stalk = mix(vec3f(0.16,0.09,0.045),vec3f(0.97,0.73,0.25),y*(0.6+0.9*v.light.x));
  var color = mix(stalk,grain,smoothstep(0.57,0.66,y));
  // A few wild poppies among the ears. Thin petal edges transmit the low sun.
  if (v.variation.x > 0.968 && y > 0.56) {
    let petal = vec2f(x,(y-0.72)*12.0);
    let radius = length(petal);
    let angle = atan2(petal.y,petal.x);
    let flower = radius - (0.74+0.13*sin(5.0*angle+v.variation.y*8.0));
    coverage = 1.0-smoothstep(-aa,aa,flower);
    color = mix(vec3f(0.16,0.03,0.04),vec3f(0.96,0.09,0.025),smoothstep(0.11,0.27,radius));
    color *= (0.51+0.44*v.light.x+0.32*radius+0.14*sin(10.0*angle));
  }
  return vec4f(mix(color,vec3f(1,0.71,0.38),v.light.y*0.73),coverage*v.light.z);
}
