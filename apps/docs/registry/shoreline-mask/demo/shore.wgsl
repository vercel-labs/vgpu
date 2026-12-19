import { ShorelineOptions, shorelineMask } from "../shoreline.wgsl";
import { perlinNoise2 } from "../../improved-perlin-noise/improved-perlin-noise.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> options: ShorelineOptions;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy-0.5*view.size)/view.size.y;
  let bars = perlinNoise2(p*3.0,3u);
  let ripple = perlinNoise2(p*18.0,11u);
  let grain = perlinNoise2(p*124.0,19u);
  let depth = 1.1+4.2*p.x+2.8*p.y+1.2*bars+0.14*ripple+0.18*sin(view.time*1.4+4.0*p.y);
  let m = shorelineMask(options,depth,fwidth(depth));
  let pores = perlinNoise2(p*46.0+view.time*vec2f(0.12,-0.08),23u);
  let edge = 1.0-smoothstep(0.0,0.18*options.surfDepth,depth);
  let foam = m.foam*smoothstep(-0.12,0.45,0.55*edge+0.86*ripple+0.52*pores+0.38*grain);
  let sand = vec3f(0.89,0.62,0.36)*(1.0-0.38*m.wet)*(0.94+0.18*grain);
  let lagoon = mix(vec3f(0.05,0.57,0.5),vec3f(0.002,0.025,0.088),smoothstep(0.0,4.5,depth));
  let bank = mix(sand,lagoon,m.water);
  return vec4f(mix(bank,vec3f(1.0),foam),1.0);
}
