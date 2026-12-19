import { ggxSpecular, ggxAlphaFromRoughness } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { FroxelVolumetricFogGrid, froxelVolumetricFogSample, froxelVolumetricFogApply } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
import { PcssOptions, pcssShadow, pcssBias } from "../../../pcss-shadows/pcss.wgsl";
import { streetLampOrigin, streetLampSpace, streetNoise } from "../night-street.wgsl";
struct Lens { size: vec2f, jitter: vec2f, mirror: f32, time: f32, shadows: u32 }
@group(0) @binding(0) var<uniform> grid: FroxelVolumetricFogGrid;
@group(0) @binding(1) var<uniform> lens: Lens;
@group(0) @binding(2) var integrated: texture_3d<f32>;
@group(0) @binding(3) var linearClamp: sampler;
@group(0) @binding(4) var reflected: texture_2d<f32>;
@group(0) @binding(5) var warmMap: texture_2d<f32>;
@group(0) @binding(6) var coolMap: texture_2d<f32>;
@group(0) @binding(7) var nearestDepth: sampler;
@group(0) @binding(8) var<uniform> shadow: PcssOptions;
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) point: vec4f,
}
@vertex fn vs_main(@location(0) point: vec4f) -> Vertex {
  let rel = point.xyz * vec3f(1,lens.mirror,1) - grid.position;
  let z = dot(rel,grid.forward);
  let xy = vec2f(dot(rel,grid.right)/grid.aspect,dot(rel,grid.up))/grid.tanHalfFov;
  let jitter = lens.jitter * vec2f(-2,2) / lens.size;
  // Material is constant per indexed triangle. Clip the asphalt in the mirror
  // before rasterization rather than discarding inside the material switch.
  let clip = vec4f(xy+jitter*z,z-0.055,z);
  return Vertex(select(clip,vec4f(0,0,-1,1),lens.mirror < 0.0 && point.w == 0.0),point);
}
fn lamp(p: vec3f, normal: vec3f, view: vec3f, albedo: vec3f, alpha: f32, origin: vec3f, power: vec3f) -> vec3f {
  let ray = origin-p;
  let light = normalize(ray);
  let spec = ggxSpecular(normal,view,light,alpha,vec3f(0.036));
  return (albedo*0.318+min(spec,vec3f(3.2))) * saturate(dot(normal,light)) * power / (1.0+dot(ray,ray));
}
fn visibility(map: texture_2d<f32>, point: vec3f, index: u32) -> f32 {
  let q = streetLampSpace(point,index);
  let uv = q.xy * vec2f(1,-1) / shadow.width + 0.5;
  if (lens.shadows == 0u || q.z <= shadow.near || q.z >= 12.0) { return 1.0; }
  var settings = shadow;
  settings.bias = pcssBias(q.z,0.0,0.0,shadow.bias,10u);
  let edge = max(abs(uv.x-0.5),abs(uv.y-0.5));
  return mix(pcssShadow(map,nearestDepth,uv,q.z,settings),1.0,smoothstep(0.41,0.5,edge));
}
@fragment fn fs_main(input: Vertex) -> @location(0) vec4f {
  let p = input.point.xyz;
  let id = u32(round(input.point.w));
  let eye = grid.position * vec3f(1,lens.mirror,1);
  let v = normalize(eye-p);
  let face = normalize(cross(dpdy(p),dpdx(p)));
  var n = select(-face,face,dot(face,v)>0.0);
  let uv = input.pos.xy/lens.size;
  let coord = vec2f(p.x+p.z,p.y);
  let dirt = streetNoise(coord*6.0)*0.5 + streetNoise(coord*43.0)*0.5;
  var paint = vec3f(0.035,0.045,0.054);
  var emission = vec3f(0);
  let hot = vec3f(1.0,0.32,0.074);
  let cool = vec3f(0.08,0.53,1.0);
  var roughness = 0.59;
  switch id {
    case 0u: {
      let grit = streetNoise(p.xz*118.0);
      let puddle = smoothstep(0.19,0.72,streetNoise(p.xz*vec2f(1.25,2.2)) + grit*0.21);
      let ripple = streetNoise(p.xz*vec2f(6.0,44.0)+vec2f(0,lens.time*0.35));
      let bump = vec2f(grit-0.5,ripple-0.5);
      let distortion = bump * mix(0.103,0.013,puddle);
      n = normalize(vec3f(distortion.x,1,distortion.y));
      paint = vec3f(0.026,0.033,0.049)*(0.4+grit);
      let stripe = abs(abs(p.x)-3.28);
      if (stripe < 0.038 && grit > 0.21) { paint += vec3f(0.4,0.27,0.1); }
      roughness = mix(0.53,0.26,puddle);
      let fresnel = 0.07+0.63*pow(1.0-saturate(dot(n,v)),5.0);
      let reflection = textureSampleLevel(reflected,linearClamp,uv+distortion*vec2f(0.44,1.4),0.0).rgb;
      emission = reflection * fresnel * (0.18 + puddle*0.82);
    }
    case 2u: {
      let row = floor(p.y*6.0);
      let brick = fract(vec2f(coord.x*2.4+row*0.5,p.y*6.0));
      paint = vec3f(0.22,0.09,0.07)*select(0.36,1.0,min(brick.x,brick.y)>0.065);
    }
    case 3u: { paint = vec3f(0.35,0.28,0.21); }
    case 4u: { paint = vec3f(0.38,0.135,0.044)*(0.55+streetNoise(coord*vec2f(25,2))); }
    case 5u: { emission = hot*(1.25+0.65*dirt); }
    case 6u: { emission = vec3f(6.5,3.25,1.08); }
    case 7u: { emission = vec3f(3.5,0.042,0.019); }
    case 8u: { emission = cool*4.5; }
    case 9u: { emission = vec3f(0.85,0.48,0.21)*(0.45+0.5*streetNoise(coord*vec2f(6,0.1))); }
    case 10u: { paint = vec3f(0.015,0.035,0.052); roughness = 0.25; }
    case 11u: { paint = vec3f(0.17,0.18,0.22); }
    case 12u: { paint = vec3f(0.48,0.018,0.009); }
    case 13u: { paint = vec3f(0.8,0.76,0.54); }
    case 14u: { emission = vec3f(5.3,0.34,0.021)*(0.3+0.7*abs(dot(n,v))); }
    case 17u: { emission = vec3f(0.03,1.6,1.35); }
    default: {}
  }
  paint *= 0.64 + 0.52*dirt;
  let alpha = ggxAlphaFromRoughness(roughness);
  var rgb = paint*vec3f(0.035,0.078,0.14) + emission;
  let receiver = p + n*0.012;
  let warm = visibility(warmMap,receiver,0u);
  let blue = visibility(coolMap,receiver,1u);
  rgb += lamp(p,n,v,paint,alpha,streetLampOrigin(0u),hot*25.0)*warm;
  rgb += lamp(p,n,v,paint,alpha,vec3f(-2.52,3.82,-7.1),vec3f(6.0,0.37,0.14));
  rgb += lamp(p,n,v,paint,alpha,streetLampOrigin(1u),cool*21.0)*blue;
  rgb += lamp(p,n,v,paint,alpha,vec3f(-2.69,4.46,-10.2),hot*14.0);
  rgb += lamp(p,n,v,paint,alpha,vec3f(2.69,4.46,-15.2),cool*36.0);
  if (id == 0u) {
    rgb *= 0.57+0.64*streetNoise(p.xz*vec2f(83,260));
  }
  // Short-range practical lights from the hanging lanterns and street lamps.
  let nearest = vec3f(select(-4.33,-0.71,p.x > -2.52),2.33,-7.61);
  rgb += paint * vec3f(1.9,0.29,0.045)*exp(-length(nearest-p)*2.7);
  let spill = max(0.0,1.0-length(p-vec3f(3.12,4.01,-8.4))/5.2);
  rgb += paint * cool * spill*spill*1.8;
  let air = froxelVolumetricFogSample(grid,integrated,linearClamp,uv,length(eye-p));
  let lit = froxelVolumetricFogApply(rgb,air);
  let cameraRay = -v;
  let lampRay = vec3f(3.27,4.01,-8.4)-eye;
  let r = length(cross(cameraRay,lampRay));
  let halo = cool*0.31*exp(-r*2.9)*smoothstep(8.0,9.1,length(p-eye));
  return vec4f(lit+halo,max(0.1,1.0/input.pos.w));
}
