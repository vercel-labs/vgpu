import { cdlodMorph } from "../cdlod.wgsl";
struct View { eye: vec3f, aspect: f32 }
struct Tile { origin: vec2f, side: f32, level: f32, band: vec2f, padding: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> patches: array<Tile>;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) bary: vec3f,
  @location(2) lod: f32,
}

fn height(p: vec2f) -> f32 {
  let q = p * 0.024;
  let ridge = sin(q.x + 1.4*sin(q.y*0.7) + q.y*0.6);
  return 9.0*ridge + 4.0*cos(q.y*1.7-q.x*0.4) + 2.0*sin(3.7*q.x+q.y)*cos(3.1*q.y);
}

@vertex
fn vs_main(@builtin(vertex_index) i: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let tile = patches[instance];
  let corners = array(vec2u(0,0),vec2u(0,1),vec2u(1,0),vec2u(1,0),vec2u(0,1),vec2u(1,1));
  let grid = vec2u(i/6u%4u,i/24u) + corners[i%6u];
  let stepSize = tile.side * 0.25;
  let p = tile.origin + vec2f(grid)*stepSize;
  let d = distance(view.eye,vec3f(p.x,height(p),p.y));
  let local = cdlodMorph(grid,d,tile.band);
  let xz = tile.origin + local*stepSize;
  let world = vec3f(xz.x,height(xz),xz.y);
  let extent = min(225.0,470.0/view.aspect);
  let screen = vec2f(world.x/view.aspect,world.y*2.0-0.56*world.z)/extent;
  let clip = vec4f(screen,0.5-(world.z+world.y)*0.0008,1.0);
  let bary = array(vec3f(1,0,0),vec3f(0,1,0),vec3f(0,0,1));
  // Show the continuous level, not a discontinuous color change when nodes split.
  let blend = 1.0-cdlodMorph(vec2u(1),d,tile.band).x;
  return Vertex(clip,world,bary[i%3u],tile.level+blend);
}

@fragment
fn fs_main(v: Vertex) -> @location(0) vec4f {
  let n = normalize(cross(dpdy(v.world),dpdx(v.world)));
  let light = 0.28+0.72*saturate(dot(n,normalize(vec3f(-0.8,0.57,-0.4))));
  let cool = mix(vec3f(0.02,0.72,0.66),vec3f(0.055,0.15,0.43),saturate(v.lod-1.0));
  let color = mix(vec3f(1.0,0.48,0.10),cool,saturate(v.lod));
  let edge = smoothstep(vec3f(0),fwidth(v.bary)*0.68,v.bary);
  let fill = min(edge.x,min(edge.y,edge.z));
  return vec4f(color*light*(0.16+0.84*fill),1);
}
