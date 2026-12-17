import { Camera, eye, up, project, index3 } from "./dessert.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage,read> vertices: array<vec4f>;
@group(0) @binding(2) var<storage,read> field: array<f32>;
@group(0) @binding(3) var studio: texture_2d<f32>;

fn sampleField(q: vec3i) -> f32 {
  return field[index3(clamp(q,vec3i(0),vec3i(128,64,64)))];
}
fn gradient(q: vec3i) -> vec3f {
  let e = vec3i(1,0,0);
  return vec3f(sampleField(q-e)-sampleField(q+e),sampleField(q-e.yxy)-sampleField(q+e.yxy),sampleField(q-e.yzx)-sampleField(q+e.yzx));
}
struct Vertex { @builtin(position) clip: vec4f, @location(0) normal: vec3f, @location(1) p: vec3f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let q = vertices[i].xyz;
  let p = (q-vec3f(64,2,32))/vec3f(4,3.25,4);
  let n = mix(gradient(vec3i(q)),gradient(vec3i(ceil(q))),dot(fract(q),vec3f(1)));
  return Vertex(project(p,camera),n*vec3f(4,3.25,4),p);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let pixel = vec2i(v.clip.xy);
  let depth = dot(eye(),v.p);
  let gap = depth-textureLoad(studio,pixel,0).a;
  if (gap<0) { discard; }
  let n = normalize(v.normal+vec3f(0.000001));
  let ray = reflect(-eye(),n);
  let edge = pow(1-saturate(dot(n,eye())),4.0);
  let syrup = select(0.0,camera.syrup,v.p.x>0);
  let shift = vec2f(-n.x,dot(n,up()))*camera.scale*min(gap*0.45,1.7);
  // A finite aperture softens the refracted silhouette of the mould.
  var behind = vec3f(0);
  for (var i=0; i<9; i++) {
    let offset = vec2f(f32(i%3)-1,f32(i/3)-1)*camera.scale*0.14;
    behind += textureLoad(studio,clamp(pixel+vec2i(shift+offset),vec2i(0),vec2i(camera.size)-1),0).rgb/9;
  }
  let jet = smoothstep(4.1,5.85,v.p.y);
  let path = mix(min(gap,1.65),1.64,jet)*(1-0.6*abs(n.x))*(1-0.52*edge);
  let absorb = mix(vec3f(0.73,0.24,0.07),vec3f(0.58,1.99,5.8),syrup);
  let transmit = exp(-path*absorb);
  let light = mix(vec3f(0.42,0.74,0.9),vec3f(1.3,0.63,0.09),syrup);
  let scatter = mix(vec3f(0.002,0.047,0.086),vec3f(0.085,0.013,0.001),syrup);
  let sky = mix(vec3f(0.24,0.46,0.66),vec3f(1.22,0.84,0.34),syrup);
  let horizon = smoothstep(-0.6,0.8,ray.x+0.4*ray.y);
  let source = mix(behind,sky*(0.46+0.75*horizon),jet*0.62);
  var c = source*transmit+scatter*(1-transmit);
  c += light*(0.02+0.18*jet*abs(n.x))*exp(-path*0.48);
  // Tall softboxes and a narrow mullion reflected in the moving surface.
  let panel = smoothstep(0.62,0.69,-ray.z)*smoothstep(-0.35,-0.28,ray.y)*(1-smoothstep(0.54,0.61,ray.y));
  let window = panel*(0.12+0.88*smoothstep(0.025,0.05,abs(ray.x+0.15)));
  let strip = exp(-450*(ray.x+0.74)*(ray.x+0.74))*smoothstep(-0.1,0.3,ray.z);
  let soft = smoothstep(0.89,0.985,ray.x);
  let glint = pow(max(0.0,dot(ray,normalize(vec3f(-0.54,0.68,0.49)))),95.0);
  let rim = smoothstep(0.7,0.99,abs(ray.x))*smoothstep(0.08,0.6,ray.z);
  let dark = smoothstep(0.48,0.58,ray.x)*(1-smoothstep(0.74,0.82,ray.x));
  c *= 1-0.48*dark;
  c += vec3f(0.38,0.54,0.68)*rim;
  c = mix(c,vec3f(0.82,0.91,0.99),0.45*edge);
  c += vec3f(1,0.94,0.81)*(window*(0.12+0.52*edge)+0.87*strip+0.56*soft+1.1*glint);
  return vec4f(c,1);
}
