import { View, eye, up } from "../breakfast.wgsl";
import { thicknessTranslucency, ThicknessTranslucencyParams } from "../../thickness-translucency/thickness-translucency.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> vertices: array<vec4f>;
@group(0) @binding(2) var<storage,read> field: array<f32>;
@group(0) @binding(3) var plate: texture_2d<f32>;
fn at(q: vec3i) -> f32 {
  let p = clamp(q,vec3i(0),vec3i(96,56,96));
  return field[p.x+97*(p.y+57*p.z)];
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
  // Stretch only the straight column above the coil to reach beyond portrait crops.
  let p = vec3f(0, max(q.y-46,0.0)*2.5,0)+0.25*q-vec3f(12,5.65,12);
  let n = mix(outward(vec3i(q)),outward(vec3i(ceil(q))),dot(fract(q),vec3f(1)));
  let t = dot(p,eye());
  return Vertex(vec4f(2*view.scale*vec2f(p.x,dot(p,up()))/view.size,0.5-0.025*t,1),n,t);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let pixel = vec2i(v.clip.xy);
  let back = textureLoad(plate,pixel,0);
  if (back.a>v.t) { discard; }
  let n = normalize(v.n+vec3f(0.00001));
  let ray = reflect(-eye(),n);
  let edge = pow(1-saturate(dot(eye(),n)),3.0);
  let refracted = textureLoad(plate,clamp(pixel+vec2i(view.scale*0.56*vec2f(-n.x,dot(n,up()))),vec2i(0),vec2i(view.size)-1),0);
  let xy = (v.clip.xy-view.size*0.5)*vec2f(1,-1)/view.scale;
  let world = vec3f(xy.x,5.65,0)+up()*xy.y+v.t*eye();
  let column = smoothstep(7.3,8.4,world.y);
  let sheet = smoothstep(6.0,6.6,world.y)*(1-column);
  let thick = mix(min(v.t-back.a,2.4),0.82,column)*(1-0.8*edge);
  let transmission = exp(-thick*vec3f(0.48,1.34,3.6));
  let glow = thicknessTranslucency(n,normalize(vec3f(-0.4,0.3,-1)),eye(),exp(-0.6*thick),ThicknessTranslucencyParams(0.2,3,1,0.35));
  var color = (mix(refracted.rgb,vec3f(1.0,0.69,0.24),column)+vec3f(0.13,0.34,0.01))*transmission+vec3f(0.32,0.23,0.008)*glow;
  color = mix(color,vec3f(0.77,0.32,0.016)+vec3f(0.26,0.46,0.09)*abs(n.x),0.56*column);
  color += vec3f(0.19,0.088,0.002)*(0.6+0.4*ray.y);
  let window = smoothstep(0.64,0.71,-ray.z)*smoothstep(-0.12,0.0,ray.y)*(1-smoothstep(0.58,0.68,ray.x));
  let strip = smoothstep(0.94,0.99,-ray.x);
  color += vec3f(1,0.92,0.73)*(window*(0.08+edge*0.6)+strip*0.72+edge*0.37);
  let glint = exp(-550*(ray.x+0.76)*(ray.x+0.76))*smoothstep(0.0,0.5,ray.z);
  color += vec3f(0.9,0.8,0.63)*(glint+0.53*smoothstep(0.91,1,ray.x));
  color *= 1-0.48*column*smoothstep(0.1,0.75,-n.y);
  // A broad, divided window reflected across the pool. Parallax moves
  // the reflection over the surface as the local slope changes.
  let pane = world.xz+vec2f(3.5,-1.2)+vec2f(ray.x,ray.y-0.45)*4.1;
  let reflection = exp(-dot(pane*pane,vec2f(0.14,0.094)))*(0.64+0.36*smoothstep(0.04,0.34,abs(pane.x)));
  let film = saturate((world.y-6.32+0.045*world.z)*1.28);
  let amber = mix(vec3f(1,0.59,0.06),vec3f(0.49,0.135,0.009),film);
  let butter = 1-smoothstep(1.9,3.0+view.melt,length(world.xz-vec2f(-3.7,-3.1)));
  let wet = mix(amber,vec3f(1.08,0.84,0.32),butter*(0.36+0.5*view.melt));
  color = mix(color,wet,0.58*sheet*saturate(n.y));
  color += vec3f(1,0.91,0.71)*reflection*sheet*0.61;
  let bounce = world.xz-vec2f(3.9,2.2)+ray.xz*2.2;
  color += vec3f(0.28,0.18,0.04)*exp(-dot(bounce*bounce,vec2f(0.64,0.19)))*sheet;
  let thin = max(1-smoothstep(0.3,1.6,thick),0.6*edge);
  color = mix(color,refracted.rgb*vec3f(1.24,0.94,0.51),0.31*thin*(1-column));
  return vec4f(color,1);
}
