// The tower as the sun sees it: metres from the sun.
import { rodSkin } from "../breakable-rods.wgsl";
import { sunward } from "./shared.wgsl";
@group(0) @binding(0) var shown: texture_2d<f32>;
struct Vertex { @builtin(position) clip: vec4f, @location(0) depth: f32 }
@vertex fn vs_main(@location(0) offset: vec3f, @location(1) across: vec3f, @location(2) stride: vec3f, @location(3) piece: u32, @location(4) look: vec3f) -> Vertex {
  let p = sunward(rodSkin(shown, piece, offset, across, stride, 1.0).place);
  return Vertex(vec4f(p.xy, p.z / 12.0 + 0.0 * look.x, 1.0), p.z);
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f { return vec4f(in.depth, 0.0, 0.0, 1.0); }
