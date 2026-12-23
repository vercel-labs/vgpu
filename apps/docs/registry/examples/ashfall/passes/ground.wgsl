// The mountain and the ridges behind it: rings of quads centred on the crater.
import { Camera, LAND, FAR, SHADE_FALL, project, valleyMist, landHeight } from "../ashfall.wgsl";
import { SkyViewLut, skyViewLutSunLight, skyViewLutAmbient, skyViewLutLuminance } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeApply, aerialPerspectiveVolumeSample } from "../../../aerial-perspective-volume/aerial-perspective-volume.wgsl";
import { VolumeLoop, volumeLoopSample } from "../../../volume-loop/volume-loop.wgsl";
import { Ray, rayAabb } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { simplexNoise2, simplexNoise3 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var land: texture_2d<f32>;
@group(0) @binding(2) var<uniform> sky: SkyViewLut;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var transmittance: texture_2d<f32>;
@group(0) @binding(5) var linear: sampler;
@group(0) @binding(6) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(7) var inscatter: texture_3d<f32>;
@group(0) @binding(8) var clearness: texture_3d<f32>;
@group(0) @binding(9) var recording: texture_3d<f32>;
@group(0) @binding(10) var<uniform> loop_: VolumeLoop;
@group(0) @binding(11) var ridges: texture_2d<f32>;
@group(0) @binding(12) var<uniform> plume: Plume;
@group(0) @binding(13) var sunlit: texture_2d<f32>;
@group(0) @binding(14) var sunlitFar: texture_2d<f32>;
// `taken` is 0 until the recording holds something: an empty one would read as no sunlight at all.
struct Plume { origin: vec3f, cell: f32, extent: vec3f, time: f32, sky: vec3f, taken: f32 }

fn bed(p: vec2f) -> vec4f { return landHeight(land, ridges, linear, p); }
struct Vertex { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) sun: vec3f, @location(2) ambient: vec3f }
const AROUND = 512u;
const RINGS = 210u;
@vertex fn vs_main(@builtin(vertex_index) index: u32) -> Vertex {
  let quad = index / 6u;
  let k = index % 6u;
  let c = vec2u(u32(k == 1u || k == 3u || k == 4u), u32(k == 2u || k == 4u || k == 5u));
  let ring = f32(quad / AROUND + c.x) / f32(RINGS);
  let w = f32(quad % AROUND + c.y) / f32(AROUND) * 6.2831853;
  let r = 3600.0 * ring + 56000.0 * pow(ring, 7.0);
  let p = r * vec2f(cos(w), sin(w));
  let world = vec3f(p.x, bed(p).x, p.y);
  return Vertex(project(camera, world), world, skyViewLutSunLight(sky, transmittance, linear), skyViewLutAmbient(sky, skyView, linear));
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let p = in.world.xz;
  let toEye = camera.eye - in.world;
  let distance = length(toEye);
  let cell = bed(p);
  let far = smoothstep(2600.0, 5200.0, length(p));
  let e = mix(9.0, 60.0, far);
  let base = vec2f(bed(p + vec2f(e, 0)).x - bed(p - vec2f(e, 0)).x, bed(p + vec2f(0, e)).x - bed(p - vec2f(0, e)).x) / (2.0 * e);
  // Rock the erosion grid is too coarse to hold: ribs across the slope, boulders and scree.
  let detail = 1.0 - smoothstep(5000.0, 12000.0, distance);
  let warp = simplexNoise3(in.world * 0.0045, 3u);
  let q = in.world * vec3f(0.013, 0.0072, 0.013) + 0.6 * warp;
  let h0 = simplexNoise3(q, 4u);
  let ribs = vec2f(simplexNoise3(q + vec3f(0.10, 0, 0), 4u) - h0, simplexNoise3(q + vec3f(0, 0, 0.10), 4u) - h0) / 0.10;
  let g = in.world * 0.052;
  let h1 = simplexNoise3(g, 5u);
  let grit = vec2f(simplexNoise3(g + vec3f(0.12, 0, 0), 5u) - h1, simplexNoise3(g + vec3f(0, 0, 0.12), 5u) - h1) / 0.12;
  let f = in.world * 0.17;
  let h2 = simplexNoise3(f, 9u);
  let pebble = vec2f(simplexNoise3(f + vec3f(0.14, 0, 0), 9u) - h2, simplexNoise3(f + vec3f(0, 0, 0.14), 9u) - h2) / 0.14;
  let slope = base + (0.24 * ribs + 0.17 * grit + 0.11 * pebble) * mix(1.0, 0.35, far) * mix(0.4, 1.0, detail);
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  let steep = 1.0 - normalize(vec3f(-base.x, 1.0, -base.y)).y;
  // Dark lava, paler scree in the gullies, iron-red scoria round the crater, fresh ash on what lies flat.
  let r = length(p);
  let bands = 0.5 + 0.5 * sin(in.world.y * 0.045 + 5.0 * warp + 1.5 * h0);
  var albedo = mix(vec3f(0.072, 0.061, 0.055), vec3f(0.150, 0.118, 0.096), smoothstep(-0.6, 0.8, h0 + 0.5 * warp));
  albedo = mix(albedo, albedo * vec3f(1.25, 1.02, 0.86), bands * smoothstep(0.12, 0.35, steep));
  let settled = smoothstep(0.4, 9.0, cell.z);
  albedo = mix(albedo, vec3f(0.185, 0.160, 0.140), 0.6 * settled);
  let scoria = smoothstep(1000.0, 1290.0, in.world.y + 60.0 * h0) * (1.0 - far);
  albedo = mix(albedo, vec3f(0.150, 0.072, 0.048), 0.55 * scoria);
  let dusted = 1.0 - smoothstep(0.08, 0.30, steep + 0.05 * h1);
  albedo = mix(albedo, vec3f(0.205, 0.195, 0.185), 0.45 * dusted * smoothstep(-0.4, 0.4, warp + 0.4 * h1));
  albedo = mix(albedo, vec3f(0.060, 0.074, 0.050), 0.6 * (1.0 - smoothstep(330.0, 640.0, in.world.y + 90.0 * warp)));
  albedo *= 0.88 + 0.22 * h1 + 0.16 * h2;
  // Ridges far off carry more forest and less light.
  albedo = mix(albedo, vec3f(0.050, 0.056, 0.052), 0.75 * far);
  // Shade from the land, baked near and far, then from the ash above it. The recording already holds the ash's
  // depth towards the sun, so one look where the sunbeam leaves its box is enough.
  let inner = 1.0 - smoothstep(0.80, 0.98, max(abs(p.x), abs(p.y)) / (0.5 * LAND));
  var lit = mix(textureSampleLevel(sunlitFar, linear, p / FAR + 0.5, 0.0).r, textureSampleLevel(sunlit, linear, p / LAND + 0.5, 0.0).r, inner);
  let span = rayAabb(Ray(in.world, 0.0, sky.sunDirection, 1e5), plume.origin, plume.origin + plume.extent);
  if (plume.taken > 0.0 && lit > 0.0 && span.y > span.x) {
    let q = (in.world + sky.sunDirection * span.x - plume.origin) / plume.extent;
    lit *= pow(max(volumeLoopSample(loop_, recording, linear, q, plume.time, vec3f(0.0)).y, 0.004), 0.7 * SHADE_FALL);
  }
  // Hollows see less of the sky than ribs: compare the height with its surroundings.
  let around = (bed(p + vec2f(70, 0)).x + bed(p - vec2f(70, 0)).x + bed(p + vec2f(0, 70)).x + bed(p - vec2f(0, 70)).x) * 0.25;
  let hollow = clamp(0.62 + 0.15 * h0 - 0.02 * (around - cell.x), 0.25, 1.0);
  var c = albedo / 3.14159265 * (in.sun * lit * max(dot(n, sky.sunDirection), 0.0)) + albedo * in.ambient / 3.14159265 * hollow * (0.55 + 0.45 * n.y) * 1.25;
  c += albedo * in.sun * 0.012 * max(dot(n, normalize(vec3f(-sky.sunDirection.x, 0.35, -sky.sunDirection.z))), 0.0);
  // The vent lights the inside of the crater's lip.
  let lip = exp(-pow((r - 95.0) / 85.0, 2.0)) * smoothstep(1180.0, 1330.0, in.world.y);
  c += albedo * vec3f(2.6, 0.42, 0.06) * lip * (0.35 + 0.65 * max(dot(n, normalize(vec3f(-p.x, 40.0, -p.y))), 0.0)) * 0.10;
  let at = in.clip.xy / camera.size;
  c = aerialPerspectiveVolumeApply(c, aerialPerspectiveVolumeSample(air, inscatter, clearness, linear, at, distance));
  // Dust and moisture that clear air leaves out: far ridges sink into the light of the horizon.
  let level = normalize(vec3f(-toEye.x, 0.012 * distance, -toEye.z));
  c = mix(c, 0.92 * skyViewLutLuminance(sky, skyView, linear, level), 1.0 - exp(-max(distance - 6000.0, 0.0) / 21000.0));
  // Dawn mist in the valleys, bright towards the sun.
  let drift = p / 2300.0 + vec2f(-0.0030 * camera.time, 0.0);
  let billow = simplexNoise2(drift, 6u) + 0.5 * simplexNoise2(drift * 2.7, 7u) + 0.25 * simplexNoise2(drift * 6.1, 8u);
  let mist = valleyMist(camera.eye, in.world, billow);
  let glow = pow(max(dot(-toEye / distance, sky.sunDirection), 0.0), 3.0);
  let fog = in.ambient * 0.34 + in.sun * (0.040 + 0.11 * glow) * (0.8 + 0.35 * billow);
  c = mix(c, mix(fog, 0.92 * skyViewLutLuminance(sky, skyView, linear, level), 1.0 - exp(-max(distance - 6000.0, 0.0) / 21000.0)), mist);
  return vec4f(c, dot(in.world - camera.eye, camera.forward));
}
