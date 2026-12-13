import { CourtyardView, courtyardLight } from "../courtyard.wgsl";
import { pcssBias, PcssOptions, pcssShadowRotated } from "../../pcss-shadows/pcss.wgsl";
import { momentShadow, momentShadowSample } from "../../moment-shadow-mapping/moments.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc, skyViewLutSunLight, skyViewLutAmbient } from "../../sky-view-lut/sky-view-lut.wgsl";
@group(0) @binding(0) var<uniform> camera: CourtyardView;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var linearClamp: sampler;
@group(0) @binding(5) var depth: texture_2d<f32>;
@group(0) @binding(6) var surfaces: texture_2d<f32>;
@group(0) @binding(7) var contacts: texture_2d<f32>;
@group(0) @binding(8) var shadowMap: texture_2d<f32>;
@group(0) @binding(9) var nearest: sampler;
@group(0) @binding(10) var moments: texture_2d<f32>;

fn hash(p: vec2f) -> f32 {
  var a = fract(p.xyx * vec3f(0.1031,0.103,0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
fn grain(p: vec2f) -> f32 {
  let i = floor(p);
  let f = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(hash(i),hash(i+vec2f(1,0)),f.x),mix(hash(i+vec2f(0,1)),hash(i+1.0),f.x),f.y);
}
fn finish(color: vec3f) -> vec4f {
  // A gentle toe keeps dark shutters readable. Roll off the highlights without
  // hard clipping the plaster as the direct and bounced light add up.
  let exposure = 4.25 + 4.8 * smoothstep(0.62, 1.0, camera.dusk);
  let x = max(color, vec3f(0)) * exposure;
  let mapped = x * (2.1 * x + 0.19) / (x * (2.1 * x + 0.64) + 0.17);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1);
}
fn shade(p: vec3f, n: vec3f, pixel: vec2f, eyeDepth: f32) -> f32 {
  // Map span is 16 metres; light distances are normalized over 24 metres.
  let texels = f32(textureDimensions(shadowMap).x);
  let texel = 16.0 / texels;
  let cosine = clamp(abs(dot(n, camera.sun)), 0.12, 1.0);
  let sine = sqrt(1.0 - cosine * cosine);
  let loc = courtyardLight(camera, p + n * (0.55 * texel * sine));
  let slope = min(3.0, sine / cosine) * texel / 24.0;
  let bias = pcssBias(loc.z, slope, 0.75, 0.00052, 10u);
  let uv = loc.xy * vec2f(0.5,-0.5)+0.5;
  if (any(uv != saturate(uv))) { return 1.0; }
  if (camera.moments > 0.5) {
    let footprint = max(1.0, eyeDepth / (camera.focal * texel * cosine));
    let lod = clamp(log2(footprint), 0.0, 2.0);
    let level = i32(lod);
    var filtered = momentShadowSample(moments, uv, level);
    if (fract(lod) > 0.0) {
      filtered = mix(filtered, momentShadowSample(moments, uv, level + 1), fract(lod));
    }
    return momentShadow(filtered, loc.z - max(0.0006, bias));
  }
  let angle = hash(pixel)*6.283185;
  return pcssShadowRotated(shadowMap, nearest, uv, loc.z, PcssOptions(0.29,16.0,0.32,bias), vec2f(cos(angle),sin(angle)));
}
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let xy = (pixel.xy - vec2f(camera.width,camera.height)*0.5)/camera.focal;
  let ray = camera.forward + xy.x*camera.right - xy.y*camera.up;
  let i = vec2i(pixel.xy);
  let d = textureLoad(depth,i,0).r;
  let ao = textureLoad(contacts,i,0).r;
  if (camera.mode > 1.5) { return vec4f(vec3f(ao),1); }
  if (d <= 0.0) {
    let dir = normalize(ray);
    // Preserve the LUT hue and pull the near-horizon haze into the narrow sky strip.
    let horizon = normalize(vec3f(dir.x, 0.012, dir.z));
    let haze = skyViewLutLuminance(sky, skyView, linearClamp, horizon);
    let radiance = skyViewLutLuminance(sky, skyView, linearClamp, dir);
    let air = mix(haze, radiance, smoothstep(0.12, 0.34, dir.y));
    return finish(air + skyViewLutSunDisc(sky, transmittance, linearClamp, dir));
  }
  let p = camera.eye + d * ray;
  let surface = textureLoad(surfaces,i,0);
  let n = normalize(surface.xyz);
  let id = i32(surface.w);
  let leaf = id>=6 && id<=8;
  let cosine = dot(n,camera.sun);
  let direct = select(max(0.0,cosine),0.18+0.72*abs(cosine),leaf);
  let palette = array<vec3f,14>(
    vec3f(0.52,0.338,0.22),vec3f(0.84,0.693,0.52),vec3f(0.57,0.139,0.062),vec3f(0.25,0.087,0.029),
    vec3f(0.022,0.091,0.091),vec3f(0.127,0.062,0.025),vec3f(0.133,0.21,0.036),vec3f(0.052,0.109,0.023),
    vec3f(0.276,0.315,0.079),vec3f(0.037,0.038,0.034),vec3f(0.9,0.46,0.06),vec3f(0.77,0.67,0.5),
    vec3f(0.057,0.025,0.012),vec3f(0.11,0.24,0.26));
  var base = palette[id];
  let st = vec2f(p.x+0.83*p.z,p.y+0.48*p.z);
  base *= 0.84+0.13*grain(st*2.0)+0.1*grain(st*27.0)+0.13*hash(floor(st*340.0));
  // World-anchored grain: broad strokes in limewash, inclusions in cut stone.
  let cloud = grain(st * 1.8 + grain(st * 3.1)) - 0.5;
  let pores = grain(st * 91.0) - 0.5;
  if (id == 1 || id == 11) {
    let sand = grain(st * 13.0 + 0.38 * cloud) - 0.5;
    let stain = exp(-max(p.y, 0.0) * 3.8) * (0.17 + 0.25 * cloud);
    base *= vec3f(1.0 - stain + 0.19 * sand + 0.18 * pores) + cloud * vec3f(0.18,0.24,0.31);
  }
  if (id==0) {
    var tile = p.xz / vec2f(0.84,0.55);
    tile.x += 0.5 * floor(tile.y);
    let border = abs(fract(tile + 0.002 * pores)-0.5);
    let fossil = grain(p.xz * vec2f(4, 14) + cloud * 1.7) - 0.5;
    base *= 0.94 + 0.23 * fossil + 0.23 * cloud + 0.19 * pores;
    base *= (0.82+0.3*hash(floor(tile))) * (1.0-0.39*smoothstep(0.485,0.5,max(border.x,border.y)));
  }
  let ambient = skyViewLutAmbient(sky,skyView,linearClamp);
  let sun = skyViewLutSunLight(sky,transmittance,linearClamp) * vec3f(1.05, 0.98, 0.87);
  let zenith = skyViewLutLuminance(sky, skyView, linearClamp, vec3f(0,1,0));
  let bounce = vec3f(0.026,0.019,0.012) * sun * (1.0-n.y*0.56);
  let fill = (mix(ambient,zenith,0.52)*(1.1+0.34*n.y)+bounce) * select(1.0,ao,camera.mode>0.5);
  let visibility = shade(p,n,pixel.xy,d);
  return finish(base * (fill + sun * visibility * direct * 0.31831));
}
