import { depthFootprintGather } from "../../../depth-footprint/depth-footprint.wgsl";
import { depthPointObscuranceWeight } from "../../../depth-point-obscurance/depth-point-obscurance.wgsl";
import { ggxAlphaFromRoughness, ggxBurleyDiffuse, ggxSpecular, ggxSchlickFresnelRgb } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { CourtyardView, courtyardLight } from "../courtyard.wgsl";
import { pcssBias, PcssOptions, pcssDisc, pcssRadius } from "../../../pcss-shadows/pcss.wgsl";
import { momentShadow, momentShadowSample } from "../../../moment-shadow-mapping/moments.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc, skyViewLutSunLight, skyViewLutAmbient } from "../../../sky-view-lut/sky-view-lut.wgsl";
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

fn finish(color: vec3f) -> vec4f {
  // A gentle toe keeps dark shutters readable. Roll off the highlights without
  // hard clipping the plaster as the direct and bounced light add up.
  let exposure = 4.25 + 4.8 * smoothstep(0.62, 1.0, camera.dusk);
  let x = max(color, vec3f(0)) * exposure;
  let mapped = x * (2.1 * x + 0.19) / (x * (2.1 * x + 0.64) + 0.17);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1);
}
fn shade(p: vec3f, n: vec3f, eyeDepth: f32) -> f32 {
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
  // Project each tap back to the receiver plane. Otherwise a sloping tread
  // can count as its own blocker and collapse the penumbra to a single texel.
  let gradient = vec2f(dot(n,camera.lightRight), -dot(n,camera.lightUp)) * (16.0 / 24.0) / cosine;
  // On broad planar faces the gradient is exact. On rounded profiles
  // restrict extrapolation to avoid leaking light through the far side.
  let limit = select(.002, .03, max(max(abs(n.x), abs(n.y)), abs(n.z)) > .9999);
  let z = loc.z - bias;
  let options = PcssOptions(0.29, 16.0, 0.24, bias);
  let search = min(0.006, pcssRadius(z, options.near, options));
  var blockers = vec2f(0.0);
  for (var j = 0; j < 16; j++) {
    let delta = pcssDisc[j] * search;
    blockers += depthFootprintGather(shadowMap, nearest, uv + delta, z + clamp(dot(gradient, delta), -limit, limit), .0015);
  }
  if (blockers.x < .001) { return 1.0; }
  // Fade in sub-texel blockers rather than jumping to a wide filter when
  // the first corner enters the footprint. Keep contact edges at least 1.35 texels wide.
  let mean = mix(z, blockers.y / blockers.x, smoothstep(0.0, 1.0, blockers.x));
  let radius = max(1.35 / texels, pcssRadius(z, mean, options));
  var covered = 0.0;
  // Interleave three fixed orientations for wide penumbrae. Unlike a
  // screen-space rotation they remain locked to the sun during orbit.
  let extra = smoothstep(3.0, 6.0, radius * texels);
  for (var j = 0; j < 32; j++) {
    var delta = pcssDisc[j] * radius;
    for (var k = 0; k < select(1, 3, extra > 0.0); k++) {
      let receiver = z + clamp(dot(gradient, delta), -limit, limit);
      let weight = select(extra, 1.0, k == 0);
      covered += weight * depthFootprintGather(shadowMap, nearest, uv + delta, receiver, .0006).x;
      delta = -.5 * delta + .8660254 * vec2f(-delta.y,delta.x);
    }
  }
  return 1.0 - covered / (32.0 * (1.0 + 2.0 * extra));
}
// Soften the obscurance over a 3 x 3 neighbourhood without dragging background
// visibility across a foreground silhouette.
fn contactVisibility(i: vec2i, d: f32) -> f32 {
  if (camera.mode < .5 || d <= 0.0) { return 1.0; }
  let last = vec2i(textureDimensions(contacts)) - 1;
  var sum = vec2f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let tap = textureLoad(contacts,clamp(i + vec2i(x,y),vec2i(0),last),0).rg;
      sum += vec2f(tap.x,1.0) * depthPointObscuranceWeight(tap.y-d,0.083);
    }
  }
  return sum.x/max(sum.y,.001);
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let xy = (pixel.xy - vec2f(camera.width,camera.height)*0.5)/camera.focal;
  let ray = camera.forward + xy.x*camera.right - xy.y*camera.up;
  let i = vec2i(pixel.xy);
  let d = textureLoad(depth,i,0).r;
  let ao = contactVisibility(i,d);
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
  // Linear albedo and perceptual roughness. Keep the dark enamels saturated
  // in the shade and separate their tight highlights from chalk and stone.
  let finishes = array<vec4f,18>(
    vec4f(.69,.47,.31,.76), vec4f(.96,.79,.58,.94), // paving, plaster
    vec4f(.79,.115,.038,.43), vec4f(.39,.102,.028,.38), // fired clay, cedar
    vec4f(.006,.286,.31,.29), vec4f(.155,.047,.018,.83), // enamel, bark
    vec4f(.095,.39,.046,.68), vec4f(.016,.162,.056,.72), vec4f(.31,.59,.056,.61),
    vec4f(.086,.126,.18,.35), vec4f(1,.245,.004,.38), // iron, citrus
    vec4f(.98,.875,.68,.46), vec4f(.038,.012,.037,.8), // ivory, recesses
    vec4f(.043,.57,.51,.24), vec4f(.98,.027,.133,.62), // glaze, flowers
    vec4f(.98,.52,.075,.29), vec4f(.029,.12,.35,.31), vec4f(.98,.354,.152,.9));
  let material = finishes[id];
  var base = material.rgb;
  var normal = n;
  let footprint = d / camera.focal;
  if (id == 0) {
    // Staggered stone flags. Filter the joint and rolled edge using the
    // projected pixel footprint, including foreshortening at grazing angles.
    var tile = p.xz / vec2f(.89,.61);
    tile.x += .5 * floor(tile.y);
    let q = fract(tile)-.5;
    let edge = (.5-abs(q))*vec2f(.89,.61);
    let width = footprint / max(.16, abs(normalize(ray).y));
    let joint = min(edge.x,edge.y);
    let coverage = smoothstep(.005-width*.5,.005+width*.5,joint);
    let bevel = (1.0-smoothstep(vec2f(.0),vec2f(.016+width),edge)) * sign(q);
    normal = normalize(n+vec3f(bevel.x,0,bevel.y)*(.18/(1.0+70.0*width)));
    let variation = sin(dot(floor(tile),vec2f(14.9,51.6)));
    base *= (.97+.06*variation) * mix(.69,1.0,coverage);
  }
  if (id == 3 || id == 5) {
    let along = select(p.y,p.x+.44*p.z,abs(n.y)>.65);
    let across = select(p.x+.72*p.z,p.y+.7*p.z,abs(n.y)>.65);
    let rings = 83.0*across + 2.0*sin(5.0*along+10.0*across);
    base *= 1.0 + .095*sin(rings)*(1.0-smoothstep(.009,.028,footprint));
  }
  let view = normalize(-ray);
  let nv = saturate(dot(normal,view));
  let nl = saturate(dot(normal,camera.sun));
  let roughness = material.a;
  let metal = id == 9 || id == 15;
  let f0 = select(vec3f(.04),base,metal);
  let diffuse = select(base,vec3f(0),metal);
  let specular = ggxSpecular(normal,view,camera.sun,ggxAlphaFromRoughness(roughness),f0);
  let scatter = ggxBurleyDiffuse(nv,nl,length(view+camera.sun)*.5,roughness);
  let ambient = skyViewLutAmbient(sky,skyView,linearClamp);
  let sun = skyViewLutSunLight(sky,transmittance,linearClamp) * vec3f(1.08, .96, .76);
  let zenith = skyViewLutLuminance(sky, skyView, linearClamp, vec3f(0,1,0));
  let bounce = vec3f(.048,.029,.018)*sun*(1.0-normal.y*.62);
  let fill = mix(ambient,zenith,.5)*vec3f(1.12,1.37,1.75)*(1.22+.39*normal.y)+bounce;
  // Broad sky reflection over a warm ground hemisphere. The rougher the
  // surface, the less distinct the reflected horizon and rim become.
  let reflected = reflect(-view,normal).y;
  let horizon = smoothstep(-roughness,roughness,reflected);
  let environment = mix(bounce,ambient*3.2,horizon);
  let rim = ggxSchlickFresnelRgb(nv,f0)*(1.0-.8*roughness);
  let indirect = (diffuse*fill+environment*rim)*ao;
  let visibility = shade(p,n,d);
  let direct = (diffuse*scatter+specular)*nl;
  let through = select(vec3f(0),base*.055*(1.0-nl),leaf);
  return finish(indirect + sun * visibility * (direct+through));
}
