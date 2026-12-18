import { coastGridUv, CoastCamera, CoastVertex, coastProject, coastMist } from "../rocky-coast.wgsl";
import { octDecode } from "../../../octahedral-encoding/octahedral-encoding.wgsl";
import { tilingSample } from "../../../histogram-preserving-tiling/histogram-preserving-tiling.wgsl";
import { parallaxOcclusionStart, parallaxOcclusionStep, parallaxOcclusionOffset,
  parallaxSelfShadowStart, parallaxSelfShadowStep, parallaxSelfShadow } from "../../../parallax-occlusion-mapping/parallax-occlusion-mapping.wgsl";
import { ggxSpecular } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { wettingHistoryCoverage, wettingHistoryUnpack } from "../../../wetting-history/wetting-history.wgsl";
import { pcgHash2d, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
import { simplexNoise2, simplexNoise3 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: CoastCamera;
@group(0) @binding(2) var gaussian: texture_2d<f32>;
@group(0) @binding(3) var inverse: texture_2d<f32>;
@group(0) @binding(4) var repeated: sampler;

struct Rock { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) n: vec3f, @location(2) ao: f32 }
@vertex fn vs_main(@location(0) point: vec4f, @location(1) surface: vec4f) -> Rock {
  let vertex = CoastVertex(point, surface);
  let p = vertex.position.xyz;
  return Rock(coastProject(camera, p), p, octDecode(vertex.surface.xy), vertex.surface.z * vertex.position.w);
}


struct Patch { size: f32 }
@group(0) @binding(5) var history: texture_2d<f32>;
@group(0) @binding(6) var<uniform> period: Patch;
@group(0) @binding(7) var land: texture_2d<f32>;
@group(0) @binding(8) var linear: sampler;

// Broken calcareous rims on the tide line. The same profile displaces the
// intersection and changes the reflectance, even in the grazing view.
fn shell(p: vec2f) -> f32 {
  let q = p * 36.0;
  let seed = pcgHash2d(bitcast<vec2u>(vec2i(floor(q))));
  let r = vec2f(pcgHashToUnit(seed.x), pcgHashToUnit(seed.y));
  let d = length((fract(q) - 0.5) + (r - 0.5) * 0.29);
  let radius = 0.12 + r.y * 0.22;
  return smoothstep(0.21, 0.56, r.x) * (1.0 - smoothstep(radius * 0.53, radius, d)) * smoothstep(0.01, 0.45 * radius, d);
}
fn relief(p: vec2f, crust: f32) -> f32 {
  return saturate(tilingSample(gaussian, inverse, repeated, p) + 0.46 * crust * shell(p));
}

@fragment fn fs_main(v: Rock) -> @location(0) vec4f {
  let p = v.world;
  let view = normalize(camera.eye - p);
  let dist = length(camera.eye - p);
  let l = normalize(vec3f(0.39,0.32,-0.86));
  let face = normalize(v.n);
  var n = face;
  let large = simplexNoise3(p * 1.1, 21u);
  let grain = simplexNoise3(p * 8.4, 31u);
  let fleck = simplexNoise3(p * 46.0, 14u);
  let strata = p.y + 0.18 * p.x - 0.16 * p.z + 0.043 * large + 0.012 * grain;
  let seam = abs(fract(strata * 3.27) - 0.5);
  let bedding = simplexNoise2(vec2f(strata * 14.0, p.x + p.z), 17u);
  let tide = p.y + 0.22 * large + 0.095 * grain + 0.05 * fleck;
  let crust = (1.0 - smoothstep(0.13,0.63,abs(tide - 1.47))) * smoothstep(-0.32,0.12,grain + 0.4 * large);
  let algae = (1.0 - smoothstep(0.83,1.45,tide)) * smoothstep(-0.44,0.3,large+grain);
  // Intersecting families of joints cut across bedding, not across the UV seams.
  let q = vec2f(p.x - 0.48 * p.z, p.z + 0.34 * p.x) + 0.05 * p.y;
  let faults = q * vec2f(0.85,1.24) + 0.16 * large + 0.047 * grain + 0.009 * fleck;
  let edges = abs(fract(faults) - 0.5);
  let joint = min(edges.x, edges.y);
  let crack = (1.0 - smoothstep(0.001,0.014,joint)) * smoothstep(-0.42,0.04,large + 0.32 * grain);
  let near = 1.0 - smoothstep(9.0, 23.0, dist);
  var h = 0.5;
  var shade = 1.0;
  var shellMask = 0.0;
  if (near > 0.0) {
    let axis = select(vec3f(0,1,0),vec3f(0,0,1),abs(face.y) > 0.68);
    let t = normalize(cross(axis,face));
    let b = cross(face,t);
    let uv = vec2f(dot(p,t),dot(p,b)) * 0.84;
    let basis = transpose(mat3x3f(t,b,face));
    var ray = parallaxOcclusionStart(basis * view, 0.019 * near, 7u, 32u);
    while (!ray.done) { ray = parallaxOcclusionStep(ray, relief(uv + ray.offset, crust)); }
    let hit = uv + parallaxOcclusionOffset(ray);
    h = relief(hit,crust);
    shellMask = shell(hit) * crust;
    var shadow = parallaxSelfShadowStart(basis * l, ray.depth, 0.019 * near, 5u);
    while (!shadow.done) { shadow = parallaxSelfShadowStep(shadow, relief(hit + shadow.offset, crust)); }
    shade = parallaxSelfShadow(shadow);
    let e = vec2f(1.0 / 256.0, 0);
    n = normalize(n + 2.7 * near * ((h - relief(hit + e,crust)) * t + (h - relief(hit + e.yx,crust)) * b));
  }
  let fracture = (1.0 - smoothstep(0.002,0.05,joint)) * near;
  let lip = select(vec3f(0.34,0,1),vec3f(1,0,-0.48),edges.x < edges.y);
  n = normalize(n + fracture * lip * sign(select(fract(faults.y),fract(faults.x),edges.x < edges.y) - 0.5) * 0.53);
  let marks = wettingHistoryUnpack(textureSampleLevel(history, repeated, p.xz / period.size, 0));
  let runoff = simplexNoise2(vec2f((p.x + p.z) * 8.4, p.y * 3.8 + camera.time * 3.1), 2u);
  let zones = wettingHistoryCoverage(marks * 1.25 + vec2f(0.42,0.98), tide + 0.14 * runoff, 0.24);
  let pooled = smoothstep(0.89,0.985,face.y) * smoothstep(0.22,0.56,-large - 0.17 * grain) * (1.0 - smoothstep(2.7,3.5,p.y));
  let film = max(zones.x, pooled);
  let wet = max(film, max(zones.y, 1.0 - smoothstep(1.28,2.25,tide)));
  let bands = 0.8 + 0.12 * large + 0.25 * bedding + 0.18 * grain + 0.28 * fleck;
  let pale = vec3f(0.30,0.25,0.19) * (1.0 - smoothstep(0.004,0.024,seam)) * saturate(large + 0.47);
  let base = mix(vec3f(0.086,0.093,0.098),vec3f(0.173,0.127,0.09),saturate(0.24 + large * 0.42 + bedding * 0.39));
  let mineral = smoothstep(0.63,0.86,grain * 0.42 + fleck + large * 0.37);
  let dry = base * max(0.17,bands) + 0.58 * pale + vec3f(0.17,0.114,0.047) * mineral;
  let green = mix(dry,vec3f(0.14,0.21,0.054),algae);
  let albedo = mix(green * (1.0 - 0.75 * wet),vec3f(0.82,0.73,0.57),shellMask);
  let shadeUv = coastGridUv(p.xz);
  var ao = 1.0;
  for (var i = 0; i < 6; i++) {
    let offset = vec2f(cos(f32(i) * 1.0472),sin(f32(i) * 1.0472));
    let above = textureSampleLevel(land,linear,shadeUv + offset * 0.003,0).r - p.y;
    ao -= 0.138 * smoothstep(0.0,0.65,above);
  }
  // Neighbouring fracture faces occlude the skylight on ledges.
  let towardLight = normalize(l.xz);
  for (var i = 1; i <= 5; i++) {
    let distance = 0.12 * f32(i * i);
    let uv = coastGridUv(p.xz + towardLight * distance);
    let caster = textureSampleLevel(land,linear,uv,0).r;
    ao *= 1.0 - 0.21 * smoothstep(0.04,0.24,caster - p.y - distance * 0.37);
  }
  ao *= 1.0 - 0.84 * crack;
  let dim = ao * v.ao * (0.22 + 1.26 * h) * (0.74 + 0.26 * shade);
  let diffuse = albedo * (0.31 + 0.53 * saturate(n.y) + 0.65 * shade * saturate(dot(n,l)));
  let sheen = normalize(mix(n, vec3f(0,1,0), pooled * 0.91));
  let reflected = reflect(-view,sheen);
  let glint = ggxSpecular(sheen, view, l, mix(0.61,0.21,wet) + 0.25 * shellMask, vec3f(0.035));
  let fresnel = 0.045 + 0.72 * pow(1.0 - saturate(dot(view,sheen)), 4.0);
  let glaze = smoothstep(-0.1,0.64,reflected.y) * fresnel * (0.45 * wet + 0.55 * film);
  let streak = smoothstep(-0.17,0.45,runoff + 0.38 * fleck);
  let trickle = film * (1.0 - saturate(face.y)) * (0.023 + 0.084 * streak);
  let shine = vec3f(0.41,0.55,0.61) * (trickle + pooled * (0.035 + 0.53 * fresnel));
  let color = shine + dim * (diffuse + vec3f(0.57,0.70,0.78) * glaze + min(glint,vec3f(0.72)) * shade * 0.39);
  return vec4f(coastMist(color,dist),1);
}
