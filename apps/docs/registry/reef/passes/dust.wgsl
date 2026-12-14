import { curlNoise3 } from "../../curl-noise/curl-noise.wgsl";
import { ReefView, reefClip, reefMist } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
struct Speck { @builtin(position) clip: vec4f, @location(0) colour: vec3f }
@vertex fn vs_main(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32) -> Speck {
  let seed = fract(f32(j)*vec3f(0.61803,0.75488,0.43219));
  let base = seed*vec3f(30,13,28);
  let p = base + 0.22*curlNoise3(base*0.27,view.time*0.12,7u);
  let offset = array<vec2f,3>(vec2f(0,1),vec2f(1,-1),vec2f(-1,-1))[i];
  let clip = reefClip(view,p);
  return Speck(clip+vec4f(offset*min(vec2f(0.016,0.027),vec2f(2.1)*clip.w/view.size),0,0),reefMist(p,vec3f(0.2,0.51,0.5),view));
}
@fragment fn fs_main(in:Speck) -> @location(0) vec4f { return vec4f(in.colour,1); }
