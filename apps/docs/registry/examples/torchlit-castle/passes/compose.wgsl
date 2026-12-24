// Full resolution: put colour under the filtered light, add what glows, let the steel balls mirror
// their surroundings, and paint what is behind it all.
import { Body, Frame, BALL, GROUND, KEY, TORCH, TO_KEY, albedo, glow, noise, sane, sky, viewRay } from "../shared.wgsl";
import { RefitBvhNode } from "../../../refit-bvh/refit-bvh.wgsl";
import { closest, normalAt } from "../rays.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> nodes: array<RefitBvhNode>;
@group(0) @binding(3) var<storage, read> order: array<u32>;
@group(1) @binding(0) var baseMap: texture_2d<f32>;
@group(1) @binding(1) var normalMap: texture_2d<f32>;
@group(1) @binding(2) var depthMap: texture_2d<f32>;
@group(1) @binding(3) var guideMap: texture_2d<f32>;
@group(1) @binding(4) var lightMap: texture_2d<f32>;
@group(1) @binding(5) var dustMap: texture_2d<f32>;
@group(1) @binding(6) var linear: sampler;

// The four nearest texels of light that belong to the same surface.
fn lightAt(pixel: vec2f, n: vec3f, z: f32) -> vec3f {
  let spot = (pixel - 0.25) * frame.half / frame.size - 0.5;
  let corner = floor(spot);
  let f = spot - corner;
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u);
    let at = clamp(vec2i(corner) + o, vec2i(0), vec2i(frame.half) - 1);
    let g = textureLoad(guideMap, at, 0);
    let w = (mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y)) + 0.02)
      * exp(-abs(g.w - z) / (0.012 * z + 0.02)) * pow(max(dot(g.xyz, n), 0.0), 8.0) * select(0.0, 1.0, g.w > 0.0) + 1e-6;
    sum += textureLoad(lightMap, at, 0).rgb * w;
    total += w;
  }
  return sum / total;
}

// The deep end of dusk, as the camera sees it: blue overhead and one narrow band of rose.
fn evening(d: vec3f) -> vec3f {
  let h = d.y / max(length(d.xz), 1e-3);
  let west = pow(max(0.5 + 0.5 * dot(normalize(vec2f(d.x, d.z) + 1e-5), normalize(vec2f(-0.35, -0.94))), 0.0), 1.5); // rounding can dip below 0
  let streak = 0.030 * (noise(vec3f(d.x * 5.0, h * 34.0, d.z * 5.0)) - 0.5) + 0.018 * (noise(vec3f(d.x * 13.0, h * 90.0, d.z * 13.0)) - 0.5);
  let y = h + streak;
  var c = mix(vec3f(0.0185, 0.0225, 0.0620), vec3f(0.0050, 0.0088, 0.0290), smoothstep(0.05, 0.50, h));
  let off = (y - 0.036) / select(0.026, 0.034, y > 0.036);
  let band = exp(-off * off);
  c = mix(c, mix(vec3f(0.050, 0.034, 0.066), vec3f(0.205, 0.062, 0.070), west), band * mix(0.55, 0.92, west));
  // The first stars, high up.
  let dome = d.xz / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-3) * 74.0;
  let star = vec3f(floor(dome), 3.0);
  let own = vec3f(noise(star * 1.7), noise(star * 2.3 + 9.0), noise(star * 3.1 + 21.0));
  let spot = length(fract(dome) - 0.25 - 0.5 * own.xz);
  c += vec3f(0.60, 0.68, 0.95) * 0.34 * step(0.62, own.y) * own.x * own.x * (1.0 - smoothstep(0.01, 0.075, spot)) * smoothstep(0.14, 0.42, h);
  return mix(vec3f(0.0310, 0.0310, 0.0600), c, smoothstep(-0.004, 0.030, y));
}
// The hill stands in a sea of mist, which laps over anything low and far enough out.
fn mist(color: vec3f, p: vec3f) -> vec3f {
  let r = length(p.xz);
  let drift = noise(vec3f(p.x * 0.085 + frame.time * 0.05, 1.0, p.z * 0.085)) * 0.65 + noise(vec3f(p.x * 0.21 - frame.time * 0.06, 5.0, p.z * 0.21)) * 0.35;
  let amount = smoothstep(25.0, 37.0, r + 9.0 * (drift - 0.5)) * exp(-max(p.y, 0.0) * 0.55);
  let far = 1.0 - exp(-max(r - 30.0, 0.0) * 0.010);
  let body = mix(vec3f(0.0200, 0.0245, 0.0520), vec3f(0.0310, 0.0310, 0.0600), far) * mix(0.62 + 0.80 * drift, 1.0, far * far);
  return mix(color, body, amount);
}
// Sharp snowy peaks on the horizon, two ranges deep, standing in that mist.
fn peaks(d: vec3f, behind: vec3f) -> vec3f {
  let around = atan2(d.x, d.z);
  let up = d.y / max(length(d.xz), 1e-3);
  var color = behind;
  for (var range = 0; range < 2; range++) {
    let far = f32(1 - range);
    let count = mix(37.0, 53.0, far); // a whole number of peaks, so the ring closes
    let u = (around / 6.2831853 + 0.5) * count;
    let q = vec2f(d.x, d.z) / max(length(d.xz), 1e-3) * count / 6.2831853;
    var top = -1.0;
    var face = 0.0;
    var second = vec2f(-1.0, 0.0); // the next highest mountain here, and its face
    for (var k = -1; k <= 1; k++) {
      let cell = floor(u) + f32(k);
      let id = (cell + count) % count;
      let own = vec3f(noise(vec3f(id * 3.7, 2.0, far * 9.0)), noise(vec3f(id * 5.1, 7.0, far * 9.0)), noise(vec3f(id * 7.3, 11.0, far * 9.0)));
      let x = u - cell - 0.2 - 0.6 * own.x;
      // A main summit with a lower shoulder on one side, all straight edges.
      let side = select(-1.0, 1.0, own.x > 0.5);
      let shoulder = 0.62 - abs(x - side * 0.26) * mix(1.7, 2.4, own.x);
      let crag = 0.10 * (abs(fract(x * 5.3 + own.y * 3.0) - 0.5) - 0.25) + 0.05 * (abs(fract(x * 13.7 + own.z * 5.0) - 0.5) - 0.25);
      let h = mix(0.040, 0.150, own.y * own.y) * mix(1.0, 0.75, far) * (max(1.0 - abs(x) * mix(1.6, 2.6, own.z), shoulder) + crag);
      let ridge = x + 0.10 * (noise(vec3f(q.x * 11.0, up * 120.0, q.y * 11.0)) - 0.5);
      if (h > top) {
        second = vec2f(top, face);
        top = h;
        face = ridge;
      } else if (h > second.x) { second = vec2f(h, ridge); }
    }
    let inside = smoothstep(-0.0012, 0.0012, top - up);
    let snow = smoothstep(0.52, 0.66, up / max(top, 1e-3) + 0.55 * (noise(vec3f(q.x * 9.0, up * 160.0, q.y * 9.0)) - 0.5));
    // Down in a valley the two slopes run into each other.
    let facing = 1.0 - smoothstep(vec2f(-0.015), vec2f(0.015), vec2f(face, second.y));
    let lit = mix(0.5 * (facing.x + facing.y), facing.x, smoothstep(0.0, 0.022, top - second.x));
    let rock = mix(vec3f(0.010, 0.013, 0.032), vec3f(0.030, 0.028, 0.054), lit);
    let shade = mix(rock, mix(vec3f(0.030, 0.038, 0.072), vec3f(0.105, 0.078, 0.104), lit), snow * 0.9);
    let veil = mix(mix(0.50, 0.16, f32(range)), 1.0, 1.0 - smoothstep(0.004, 0.055, up));
    color = mix(color, mix(shade, behind, saturate(veil)), inside);
  }
  return color;
}

// What a steel ball shows of its surroundings. If the light there is on screen, it is known.
fn reflection(p: vec3f, d: vec3f) -> vec3f {
  let hit = closest(&nodes, &order, &bodies, p, d, 220.0);
  let down = select(1e30, -p.y / d.y, d.y < 0.0);
  let t = min(hit.t, down);
  if (hit.body == 0u && down > 1e4) { return sky(d); }
  let at = p + d * t;
  var n = vec3f(0.0, 1.0, 0.0);
  var color = albedo(GROUND, 0.0);
  if (hit.t < down) {
    n = normalAt(bodies[hit.body], at);
    color = albedo(bodies[hit.body].material, bodies[hit.body].tint);
  }
  var arriving = sky(n) * 0.6 + KEY * max(dot(n, TO_KEY), 0.0) * 0.5;
  let clip = frame.viewProj * vec4f(at, 1.0);
  let seen = clip.xy / max(clip.w, 0.1) * vec2f(0.5, -0.5) + 0.5;
  if (clip.w > 0.1 && all(seen > vec2f(0.0)) && all(seen < vec2f(1.0))) {
    let c = vec2i(seen * frame.half);
    let g = textureLoad(guideMap, c, 0);
    if (abs(g.w - clip.w) < 0.03 * clip.w + 0.1 && dot(g.xyz, n) > 0.4) { arriving = textureLoad(lightMap, c, 0).rgb; }
  }
  return mist(color * arriving, at);
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  let ray = viewRay(frame, position.xy / frame.size - frame.jitter * vec2f(0.5, -0.5));
  let d = normalize(ray);
  let depth = textureLoad(depthMap, pixel, 0).x;
  let dust = textureSampleLevel(dustMap, linear, position.xy / frame.size, 0.0);
  if (depth <= 0.0) { return vec4f(sane(peaks(d, evening(d)) * dust.a + dust.rgb), 1.0); }
  let z = frame.eye.w / depth;
  let p = frame.eye.xyz + ray * z;
  let surface = textureLoad(normalMap, pixel, 0);
  let base = textureLoad(baseMap, pixel, 0);
  let n = surface.xyz;
  let material = floor(base.a * 8.0);
  var out = base.rgb * base.rgb * lightAt(position.xy, n, z);
  if (material == TORCH) { out += glow(surface.w); }
  if (material == BALL) {
    let c = saturate(1.0 - dot(n, -d));
    let f = 0.62 + 0.38 * c * c * c * c * c;
    out = out * (1.0 - f) + reflection(p + n * (0.03 + z * 0.0004), reflect(d, n)) * f * vec3f(0.90, 0.93, 1.0);
  }
  return vec4f(sane(mist(out, p) * dust.a + dust.rgb), 1.0);
}
