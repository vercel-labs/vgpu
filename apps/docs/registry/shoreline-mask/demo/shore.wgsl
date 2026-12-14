import { ShorelineOptions, shorelineMask, shorelinePhase } from "../shoreline.wgsl";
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
  let phase = shorelinePhase(options,view.time,0.21*ripple+0.08*grain);
  let m = shorelineMask(options,depth,fwidth(depth),phase);
  let sand = vec3f(0.89,0.62,0.36)*(1.0-0.38*m.wet)*(0.94+0.18*grain);
  let lagoon = mix(vec3f(0.05,0.57,0.5),vec3f(0.002,0.025,0.088),smoothstep(0.0,4.5,depth));
  let bank = mix(sand,lagoon,m.water);
  return vec4f(mix(bank,vec3f(1.0),m.foam),1.0);
}
