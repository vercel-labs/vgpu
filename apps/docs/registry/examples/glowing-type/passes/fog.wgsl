import { perlinNoise2 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";
import { pcgHash2d, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
struct Air { size: vec2f, time: f32, density: f32, bloomScale: f32 }
@group(0) @binding(0) var<uniform> air: Air;
@group(0) @binding(1) var emit: texture_2d<f32>;
@group(0) @binding(2) var light: texture_2d<f32>;
@group(0) @binding(3) var discs: texture_2d<f32>;
@group(0) @binding(4) var field: texture_2d<f32>;

@group(0) @binding(5) var glow: texture_2d<f32>;
@group(0) @binding(6) var linear: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = vec2i(uv*air.size);
  let source = textureLoad(emit,p,0);
  let shade = textureLoad(discs,p,0);
  let d = abs(textureLoad(field,p,0).g)/min(air.size.x,air.size.y);
  let q = (uv-0.5)*air.size/min(air.size.x,air.size.y);
  let flow = q*vec2f(2.4,4.0)+air.time*vec2f(0.027,-0.016);
  let mist = 0.78+0.38*perlinNoise2(flow,37u)+0.19*perlinNoise2(flow*3.7,41u)+0.09*perlinNoise2(flow*9.5,42u);
  let spread = textureSampleLevel(light,linear,uv,0.0).rgb;
  let attenuation = exp(-8.0*d-1.45*dot(q,q));
  let ambient = vec3f(0.002,0.002,0.005)*(1.2-0.6*min(1.0,length(q)));
  let halo = textureSampleLevel(glow,linear,uv,0.0).rgb*air.bloomScale;
  // A screen-space blur alone shines through the discs. Let the local
  // incident light gate that blur, without dimming the glass itself.
  let received = max(spread.r, max(spread.g, spread.b));
  let transmission = clamp(received * 2.0, 0.0, 1.0);
  let fog = spread*air.density*mist*attenuation*mix(0.45,1.0,transmission);
  let glass = halo*1.6*transmission+source.rgb*3.2+source.a*vec3f(3.0,1.25,0.65);
  let normal = vec2f(dpdx(shade.g),dpdy(shade.g));
  let outside = clamp(uv+normal*14.0/air.size,vec2f(0.0),vec2f(1.0));
  let reflected = textureSampleLevel(light,linear,outside,0.0).rgb;
  let rim = reflected*1.35*exp(-abs(shade.g)*0.68);
  let hdr = mix(ambient+fog+glass,ambient*0.12,shade.r)+rim;
  let grain = pcgHashToUnit(pcgHash2d(vec2u(p)).x)-0.5;
  return vec4f(pow(1.0-exp(-max(hdr,vec3f(0.0))),vec3f(1.0/2.2))+grain*0.014,1.0);
}
