import { ggxAlphaFromRoughness, ggxBurleyDiffuse, ggxSpecular, ggxSchlickFresnelRgb } from "../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { CourtyardView } from "../courtyard.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc, skyViewLutSunLight, skyViewLutAmbient } from "../../sky-view-lut/sky-view-lut.wgsl";
@group(0) @binding(0) var<uniform> camera: CourtyardView;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var linearClamp: sampler;
@group(0) @binding(5) var depth: texture_2d<f32>;
@group(0) @binding(6) var surfaces: texture_2d<f32>;
@group(0) @binding(7) var contacts: texture_2d<f32>;
@group(0) @binding(8) var sunlight: texture_2d<f32>;

// Only combine samples on the same receiving plane. Reject silhouettes and
// corners even where the depths alone would be too close to distinguish them.
fn shadowVisibility(i: vec2i, n: vec3f, d: f32, ray: vec3f) -> f32 {
  let last = vec2i(textureDimensions(sunlight)) - 1;
  let centre = textureLoad(sunlight,i,0).r;
  if (camera.moments > 0.5) { return centre; }
  let plane = dot(n,ray);
  let gradient = vec2f(dot(n,camera.right),-dot(n,camera.up))/camera.focal;
  var accum = vec2f(0);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let q = clamp(i+vec2i(x,y),vec2i(0),last);
      let offset = vec2f(q-i);
      let z = textureLoad(depth,q,0).r;
      let distance = abs((z-d)*plane + z*dot(gradient,offset));
      let w = saturate(1.0-distance * camera.focal / max(d,0.01)) *
        f32((3-abs(x))*(3-abs(y)));
      accum += vec2f(textureLoad(sunlight,q,0).r,1.0) * w;
    }
  }
  return accum.x / accum.y;
}

fn finish(color: vec3f) -> vec4f {
  // A gentle toe keeps dark shutters readable. Roll off the highlights without
  // hard clipping the plaster as the direct and bounced light add up.
  let exposure = 4.25 + 4.8 * smoothstep(0.62, 1.0, camera.dusk);
  let x = max(color, vec3f(0)) * exposure;
  let mapped = x * (2.1 * x + 0.19) / (x * (2.1 * x + 0.64) + 0.17);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1);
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
  let direct = max(0.0, cosine);
  let palette = array<vec3f,22>(
    vec3f(0.74,0.48,0.29), vec3f(0.93,0.76,0.52), vec3f(0.75,0.128,0.044), vec3f(0.48,0.148,0.039),
    vec3f(0.008,0.22,0.255), vec3f(0.255,0.074,0.027), vec3f(0.012,0.156,0.085), vec3f(0.05,0.32,0.075),
    vec3f(0.23,0.54,0.049), vec3f(0.022,0.041,0.074), vec3f(1.0,0.5,0.05), vec3f(0.99,0.87,0.65),
    vec3f(0.061,0.018,0.01),vec3f(0.025,0.51,0.54),vec3f(1.0,0.28,0.004),vec3f(0.94,0.037,0.23),
    vec3f(0.98,0.27,0.12),vec3f(1.0,0.51,0.12),vec3f(0.86,0.066,0.022),vec3f(0.017,0.048,0.083),
    vec3f(1.0,0.94,0.82),vec3f(0.42,0.37,0.6));
  var base = palette[id];
  // Cut limestone: octagonal flags with glazed blue lozenges. Filter the joints
  // analytically with the projected pixel footprint, not a random texture.
  let footprint = clamp(d / (camera.focal * max(0.1, abs(ray.y))), 0.002, 0.08);
  var roughness = 0.89;
  if (id == 0) {
    let uv = (p.xz - vec2f(0.35,0.1)) / 0.89;
    let cell = abs(fract(uv)-0.5);
    let corner = 1.0 - cell.x - cell.y;
    let seam = min(max(0.5-max(cell.x,cell.y),0.125-corner), abs(corner-0.125));
    let mortar = 1.0-smoothstep(0.005-footprint,0.009+footprint,seam);
    let inset = 1.0-smoothstep(0.12-footprint,0.13+footprint,corner);
    let tone = 0.93+0.055*cos(dot(floor(uv),vec2f(2.61,3.32)));
    let flag = mix(base*tone, vec3f(0.018,0.237,0.264), inset);
    base = mix(flag,vec3f(0.46,0.26,0.135),mortar*0.72);
    roughness = mix(0.74,0.28,inset);
  }
  if (id==3 || id==5) {
    let st = p.xz + p.y * vec2f(0.008,0.016);
    let ring = 60.0 * st.y + 3.0 * sin(st.x*5.0 + 0.4*sin(8.0*p.y));
    base *= 0.94 + 0.062 * sin(ring) + 0.037 * sin(ring*2.4);
    roughness = select(0.41,0.76,id==5);
  }
  if (id==4 || id==19) { roughness = 0.42; }
  if (id==2) { roughness = 0.61; }
  if (id==13 || id==14 || id==18) { roughness = select(0.27,0.42,id==14); }
  if (leaf) { roughness = 0.63; }
  let metal = id==9 || id==10;
  if (metal) { roughness = select(0.44,0.31,id==10); }
  let f0 = select(vec3f(0.04), base, metal);
  let v = normalize(-ray);
  let nv = max(0.0001,dot(n,v));
  let alpha = ggxAlphaFromRoughness(roughness);
  let h = normalize(v + camera.sun);
  let diffuse = ggxBurleyDiffuse(nv,direct,dot(camera.sun,h),roughness);
  let spec = ggxSpecular(n,v,camera.sun,alpha,f0);
  let ambient = skyViewLutAmbient(sky,skyView,linearClamp);
  let sun = skyViewLutSunLight(sky,transmittance,linearClamp) * vec3f(1.05, 0.98, 0.87);
  let zenith = skyViewLutLuminance(sky, skyView, linearClamp, vec3f(0,1,0));
  let bounce = vec3f(0.052,0.033,0.021) * sun * (1.0-n.y*0.69);
  let openness = select(1.0,ao,camera.mode>0.5);
  let fill = (mix(ambient,zenith,0.46)*(1.25+0.56*n.y)+bounce) * openness;
  let visibility = shadowVisibility(i,n,d,ray);
  // Two broad environment lobes: cool sky and warm reflected paving.
  let r = reflect(-v, n);
  let skyWeight = smoothstep(-roughness,0.25+roughness,r.y);
  let environment = mix(vec3f(0.11,0.069,0.038)*sun,ambient*2.6,skyWeight);
  let gloss = ggxSchlickFresnelRgb(nv,f0) * environment * (1.0-0.84*roughness) * openness;
  let pigment = select(base,vec3f(0.0),metal);
  let transmitted = select(0.0,0.085*saturate(-cosine),leaf);
  return finish(pigment * fill + gloss + sun * visibility *
    (direct * (pigment * diffuse + spec) + transmitted * base));
}
