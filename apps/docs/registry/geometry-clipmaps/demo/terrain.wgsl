import { ClipmapGrid, clipmapVertex } from "../clipmap.wgsl";
struct View { aspect: f32 }
@group(0) @binding(0) var<uniform> grid: ClipmapGrid;
@group(0) @binding(1) var<uniform> view: View;
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) band: f32,
  @location(2) bary: vec3f,
}

fn altitude(p: vec2f) -> f32 {
  var q = p * 0.009;
  var h = 0.0;
  var amplitude = 22.0;
  for (var i=0; i<6; i++) {
    h += amplitude * sin(q.x+sin(q.y))*cos(q.y);
    q = mat2x2f(1.7,1.3,-1.3,1.7)*q + 1.4;
    amplitude *= 0.42;
  }
  return h;
}

@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let v = clipmapVertex(grid,i);
  let position = vec3f(v.xz.x,altitude(v.xz),v.xz.y);
  let r = vec3f(v.relative.x,position.y-37.0,v.relative.y);
  let z = -0.94*r.z - 0.34*r.y;
  let y = 0.94*r.y - 0.34*r.z;
  let clip = vec4f(r.x * 1.9 / view.aspect, y*1.9,z-0.5,z);
  let bary = array<vec3f,3>(vec3f(1,0,0),vec3f(0,1,0),vec3f(0,0,1));
  return Vertex(clip,position,f32(v.level)+v.blend,bary[i%3u]);
}

@fragment
fn fs_main(v: Vertex) -> @location(0) vec4f {
  let n = normalize(cross(dpdy(v.world),dpdx(v.world)));
  let sun = saturate(dot(n,normalize(vec3f(-0.85,0.42,-0.34))));
  let d = length(v.world.xz-grid.camera);
  let edge = smoothstep(vec3f(0),fwidth(v.bary)*0.76,v.bary);
  let wire = (1.0-min(min(edge.x,edge.y),edge.z)) * exp(-d*0.002);
  let palette = 0.52+0.45*cos(vec3f(3.0,1.45,0.9)+v.band*1.23);
  let faces = palette*(0.13+sun*0.8);
  let fog = 1.0-exp(-d*0.0023);
  return vec4f(mix(mix(faces,vec3f(0.008,0.024,0.045),wire*0.88),vec3f(0.81,0.66,0.48),fog),1.0);
}
