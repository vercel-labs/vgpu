// The picture of `aerial-perspective-volume`: ridged hills seen from 1.5 km up, the same view twice.
// Left: the hills as they are. Right: the same hills through the air of the volume
// (surface * transmittance + inscatter). The sky above is sky-view-lut's in both. Along the bottom, the
// raw volume: the inscatter of slices 3, 7, ..., 31 for the whole view, one tile each, near to far.
// Tone mapped as 1 - exp(-exposure * L); writes linear display values.
import {
  AerialPerspectiveVolume,
  aerialPerspectiveVolumeApply,
  aerialPerspectiveVolumeRay,
  aerialPerspectiveVolumeSample,
} from "../aerial-perspective-volume.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutLuminance, skyViewLutSunDisc, skyViewLutSunLight } from "../../sky-view-lut/sky-view-lut.wgsl";

struct View { width: f32, height: f32, exposure: f32, strip: f32 }

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> volume: AerialPerspectiveVolume;
@group(0) @binding(2) var<uniform> sky: SkyViewLut;
@group(0) @binding(3) var transmittance: texture_2d<f32>;
@group(0) @binding(4) var skyView: texture_2d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var inscatterVolume: texture_3d<f32>;
@group(0) @binding(7) var transmittanceVolume: texture_3d<f32>;
@group(0) @binding(8) var volumeSampler: sampler;

const CAMERA_HEIGHT: f32 = 1.5; // km, the sky's altitude
const FAR: f32 = 90.0;          // km

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), u.x), mix(hash(i + vec2f(0.0, 1.0)), hash(i + vec2f(1.0, 1.0)), u.x), u.y);
}

// Ridged hills, km: about 0 to 1.2.
fn height(p: vec2f) -> f32 {
  var q = p / 7.0;
  var sum = 0.0;
  var amplitude = 0.55;
  for (var i = 0; i < 6; i++) {
    let n = 1.0 - abs(noise(q) * 2.0 - 1.0);
    sum += amplitude * n * n;
    q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q;
    amplitude *= 0.45;
  }
  return sum * 1.25 - 0.15;
}

fn normalAt(p: vec2f, e: f32) -> vec3f {
  let dx = height(p + vec2f(e, 0.0)) - height(p - vec2f(e, 0.0));
  let dz = height(p + vec2f(0.0, e)) - height(p - vec2f(0.0, e));
  return normalize(vec3f(-dx, 2.0 * e, -dz));
}

// Distance in km to the hills along `direction` from the camera, or -1.
fn march(direction: vec3f) -> f32 {
  var t = 0.05;
  for (var i = 0; i < 700; i++) {
    let p = vec3f(0.0, CAMERA_HEIGHT, 0.0) + direction * t;
    let gap = p.y - height(p.xz);
    if (gap < 0.0005 * t) { return t; }
    t += max(0.4 * gap, 0.002 + 0.0008 * t);
    if (t > FAR || p.y > 2.5) { break; }
  }
  return -1.0;
}

fn display(radiance: vec3f) -> vec3f {
  return 1.0 - exp(-view.exposure * radiance);
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let stripTop = view.height * (1.0 - view.strip);
  if (position.y >= stripTop) {
    // The raw volume: 8 tiles, slice 4 k + 3, the whole view in each.
    let tileWidth = view.width / 8.0;
    let tile = floor(position.x / tileWidth);
    let local = vec2f((position.x - tile * tileWidth) / tileWidth, (position.y - stripTop) / (view.height - stripTop));
    if (local.x < 0.02 || local.y < 0.04) { return vec4f(vec3f(0.01), 1.0); }
    let w = (4.0 * tile + 3.5) / volume.size.z;
    let l = textureSampleLevel(inscatterVolume, volumeSampler, vec3f(local, w), 0.0).rgb;
    return vec4f(display(l), 1.0);
  }
  let half = 0.5 * view.width;
  if (abs(position.x - half) < max(1.0, view.width / 640.0)) { return vec4f(vec3f(0.01), 1.0); }
  let right = position.x >= half;
  let uv = vec2f((position.x - select(0.0, half, right)) / half, position.y / stripTop);
  let direction = aerialPerspectiveVolumeRay(volume, uv);
  let t = march(direction);
  if (t < 0.0) {
    let lifted = normalize(vec3f(direction.x, max(direction.y, 0.0), direction.z));
    return vec4f(display(skyViewLutLuminance(sky, skyView, samp, lifted) + skyViewLutSunDisc(sky, transmittance, samp, direction)), 1.0);
  }
  let p = vec3f(0.0, CAMERA_HEIGHT, 0.0) + direction * t;
  let n = normalAt(p.xz, 0.01 + 0.0015 * t);
  let rock = vec3f(0.16, 0.14, 0.12);
  let grass = vec3f(0.07, 0.10, 0.04);
  let albedo = mix(rock, grass, smoothstep(0.75, 0.92, n.y)) * mix(0.8, 1.15, noise(p.xz * 3.0));
  let sunLight = skyViewLutSunLight(sky, transmittance, samp);
  let surface = albedo / 3.14159265 * sunLight * max(dot(n, sky.sunDirection), 0.0) + albedo * skyViewLutAmbient(sky, skyView, samp) * (0.6 + 0.4 * n.y);
  if (!right) { return vec4f(display(surface), 1.0); }
  let air = aerialPerspectiveVolumeSample(volume, inscatterVolume, transmittanceVolume, volumeSampler, uv, t * 1000.0);
  return vec4f(display(aerialPerspectiveVolumeApply(surface, air)), 1.0);
}
