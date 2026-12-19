import { curlNoise3 } from "../../../curl-noise/curl-noise.wgsl";
import { ReefView, reefClip, reefSunAt, reefAmbientAt, REEF_EXTINCTION, REEF_SUN } from "../reef.wgsl";
// Marine snow: soft specks added over the lit water. Near specks blur into faint discs (a thin lens),
// far ones are sub-pixel and spread their light over one pixel. Hidden behind surfaces by distance.
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var surfaces: texture_2d<f32>;
struct Speck { @builtin(position) clip: vec4f, @location(0) colour: vec3f, @location(1) uv: vec2f, @location(2) dist: f32 }
@vertex fn vs_main(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32) -> Speck {
  let seed = fract(f32(j)*vec3f(0.61803,0.75488,0.43219));
  let base = seed*vec3f(30,13,28);
  let p = base + 0.22*curlNoise3(base*0.27,view.time*0.12,7u);
  let corner = array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1))[i];
  let clip = reefClip(view,p);
  let dist = length(p-view.eye);
  // Radius in pixels: the speck itself (2 mm) or the blur of a lens focused at 9 m, at least 1 px.
  let size = 0.002*view.size.y/(0.91*max(clip.w,0.01));
  let blur = 3.2*abs(1.-9./max(dist,0.3))*view.size.y/720.;
  let radius = max(max(size,blur),1.);
  // Spread the same light over the disc.
  let energy = (size*size+0.6)/(radius*radius);
  let light = (reefSunAt(p,view.light)*0.35+reefAmbientAt(p,vec3f(0,1,0),view.light))*vec3f(0.85,0.95,0.9);
  let colour = light*energy*exp(-REEF_EXTINCTION*dist)*(0.6+0.8*seed.y);
  let offset = corner*radius*2.*clip.w/view.size;
  return Speck(clip+vec4f(offset,0,0),colour,corner,dist);
}
@fragment fn fs_main(in:Speck) -> @location(0) vec4f {
  let behind = textureLoad(surfaces,vec2i(in.clip.xy),0).a;
  if (in.dist>behind) { discard; }
  let r = dot(in.uv,in.uv);
  let disc = exp(-3.5*r)*(1.-smoothstep(0.7,1.,r));
  return vec4f(in.colour*disc,0);
}
