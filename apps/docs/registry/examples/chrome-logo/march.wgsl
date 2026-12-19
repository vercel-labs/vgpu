// Ray marches the logo as a chrome slab: the mask's distance field gives the
// silhouette, its inflated height gives the bulge, and every surface point
// reflects the studio HDRI, blurred by how fast the normal turns. A diagonal
// reveal front turns the flat ink logo into chrome.
struct Params {
  liquid: f32,
  time: f32,
  reveal: f32,
  flatInk: f32,
  frame: f32,
  aspect: f32,
  pixel: f32,
  scale: f32,
  yaw: f32,
  lean: f32,
  depth: f32,
  thickness: f32,
  envAngle: f32,
  envTilt: f32,
  pointer: vec2f,
  exposure: f32,
  dispersion: f32,
  blur: f32,
  contrast: f32,
  backdrop: vec3f,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var env0: texture_2d<f32>;
@group(0) @binding(4) var env1: texture_2d<f32>;
@group(0) @binding(5) var env2: texture_2d<f32>;
@group(0) @binding(6) var env3: texture_2d<f32>;
@group(0) @binding(7) var env4: texture_2d<f32>;
@group(0) @binding(8) var env5: texture_2d<f32>;
@group(0) @binding(9) var env6: texture_2d<f32>;
@group(0) @binding(10) var envSamp: sampler;
@group(0) @binding(11) var rimDir: texture_2d<f32>;

const PI = 3.14159265;
const TAU = 6.2831853;
const ENV_LEVELS = 7;
const CAM = 3.0;
const STEPS = 128;

// ---- Rotation: the logo turns toward the pointer; the studio turns with it.

fn rotY(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

fn rotX(v: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
}

fn toObject(v: vec3f) -> vec3f { return rotY(rotX(v, -params.lean), -params.yaw); }
fn toWorld(v: vec3f) -> vec3f { return rotX(rotY(v, params.yaw), params.lean); }

fn studioDir(dir: vec3f) -> vec3f {
  return normalize(rotX(rotY(dir, params.envAngle + params.pointer.x), params.envTilt + params.pointer.y));
}

// ---- Geometry: an extruded, inflated slab read from the field texture.

// A shallow rounded lip turns the reflected studio smoothly around the edge.
// Return height and its derivative with respect to signed outline distance.
fn edgeBand(distance: f32, center: f32, width: f32) -> vec2f {
  let t = clamp((-distance - center) / width, -1.0, 1.0);
  let shoulder = 1.0 - t * t;
  return vec2f(shoulder * shoulder * shoulder, 6.0 * t * shoulder * shoulder / width);
}

fn edgeProfile(distance: f32) -> vec2f {
  let lip = edgeBand(distance, 0.012, 0.012);
  return lip * 0.06 * params.thickness * params.liquid;
}

// x: distance-ish to the inflated logo. y: distance to its silhouette prism,
// which is a true lower bound whenever the point is outside the outline.
fn scene(p: vec3f) -> vec2f {
  let q = p / params.scale;
  let uv = vec2f(q.x, -q.y) + 0.5;
  let outside = max(abs(q.xy) - 0.5, vec2f(0.0));
  let f = textureSampleLevel(field, samp, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0);
  let d2 = f.r + length(outside);
  let dz = abs(q.z) - (params.thickness * f.g + edgeProfile(f.r).x);
  return vec2f(max(d2, dz), d2) * params.scale;
}

// Cubic B-spline filtering from four bilinear taps. Bilinear normals kink at
// every texel boundary, and where a spike's steep rim crosses texels at a
// shallow angle those kinks beat into bands that chrome magnifies.
fn fieldSmooth(uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(field));
  let st = uv * size - 0.5;
  let i = floor(st);
  let t = st - i;
  let t2 = t * t;
  let t3 = t2 * t;
  let w0 = (1.0 - 3.0 * t + 3.0 * t2 - t3) / 6.0;
  let w1 = (4.0 - 6.0 * t2 + 3.0 * t3) / 6.0;
  let w2 = (1.0 + 3.0 * t + 3.0 * t2 - 3.0 * t3) / 6.0;
  let w3 = t3 / 6.0;
  let g0 = w0 + w1;
  let g1 = w2 + w3;
  let c0 = (i - 0.5 + w1 / g0) / size;
  let c1 = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * textureSampleLevel(field, samp, vec2f(c0.x, c0.y), 0.0) + g1.x * textureSampleLevel(field, samp, vec2f(c1.x, c0.y), 0.0))
    + g1.y * (g0.x * textureSampleLevel(field, samp, vec2f(c0.x, c1.y), 0.0) + g1.x * textureSampleLevel(field, samp, vec2f(c1.x, c1.y), 0.0));
}

fn normalAt(p: vec3f) -> vec3f {
  let q = p / params.scale;
  let uv = clamp(vec2f(q.x, -q.y) + 0.5, vec2f(0.0), vec2f(1.0));
  let f = fieldSmooth(uv);
  let gH = f.ba;
  let slope = max(params.depth, params.thickness);
  let profile = edgeProfile(f.r);
  let outward = -gH / max(length(gH), 1e-6);
  let face = vec3f(-(slope * gH + outward * profile.y), select(-1.0, 1.0, q.z >= 0.0));
  let rim = vec3f(textureSampleLevel(rimDir, samp, uv, 0.0).xy, 0.0);
  let dz = abs(q.z) - (params.thickness * f.g + profile.x);
  let bevelWidth = mix(0.012, 0.014, params.liquid);
  let w = smoothstep(-0.5 * bevelWidth, 0.5 * bevelWidth, f.r - dz);
  return normalize(mix(normalize(face), normalize(rim + vec3f(1e-6, 0.0, 0.0)), w));
}

fn bounds() -> vec3f { return vec3f(0.5, 0.5, params.thickness + 0.01) * params.scale; }

// Full prism steps far out; fine steps within a few pixels of the silhouette
// so the closest approach (edge coverage) is measured well.
fn advance(s: vec2f) -> f32 {
  return select(max(s.x * 0.3, 0.0008), max(s.y, 0.0008), s.y > params.pixel * 6.0);
}

// ---- Environment: seven pre-blurred levels of the baked studio.

fn equirectUv(d: vec3f) -> vec2f {
  return vec2f(atan2(d.x, -d.z) / TAU + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
}

fn envLevel(i: i32, uv: vec2f) -> vec3f {
  switch i {
    case 0: { return textureSampleLevel(env0, envSamp, uv, 0.0).rgb; }
    case 1: { return textureSampleLevel(env1, envSamp, uv, 0.0).rgb; }
    case 2: { return textureSampleLevel(env2, envSamp, uv, 0.0).rgb; }
    case 3: { return textureSampleLevel(env3, envSamp, uv, 0.0).rgb; }
    case 4: { return textureSampleLevel(env4, envSamp, uv, 0.0).rgb; }
    case 5: { return textureSampleLevel(env5, envSamp, uv, 0.0).rgb; }
    default: { return textureSampleLevel(env6, envSamp, uv, 0.0).rgb; }
  }
}

fn env(dir: vec3f, spread: f32) -> vec3f {
  let uv = equirectUv(studioDir(dir));
  // spread: how far the reflection turns across one pixel, in level-0 texels.
  let lod = clamp(log2(exp2(params.blur) + spread), 0.0, f32(ENV_LEVELS - 1));
  let i = i32(floor(lod));
  let c = mix(envLevel(i, uv), envLevel(min(i + 1, ENV_LEVELS - 1), uv), lod - floor(lod));
  // Contrast pivots around mid grey so the studio can read darker and harder.
  return 0.18 * pow(max(c, vec3f(0.0)) / 0.18, vec3f(params.contrast));
}

// ---- March and shade.

struct March { hit: bool, t: f32, closest: f32, tClosest: f32 }

fn march(ro: vec3f, rd: vec3f) -> March {
  var m = March(false, 0.0, 1e9, 0.0);
  let half = bounds();
  let t0 = (-half - ro) / rd;
  let t1 = (half - ro) / rd;
  let tNear = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), min(t0.z, t1.z));
  let tFar = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), max(t0.z, t1.z));
  if (tNear > tFar || tFar < 0.0) { return m; }

  var t = max(tNear, 0.0);
  var tPrev = t;
  m.tClosest = t;
  for (var i = 0; i < STEPS; i++) {
    let d = scene(ro + rd * t);
    if (d.x < 0.0) { m.hit = true; break; }
    if (d.x < m.closest) { m.closest = d.x; m.tClosest = t; }
    tPrev = t;
    t += advance(d);
    if (t > tFar) { break; }
  }
  if (m.hit) {
    var lo = tPrev;
    var hi = t;
    for (var j = 0; j < 10; j++) {
      let mid = 0.5 * (lo + hi);
      if (scene(ro + rd * mid).x < 0.0) { hi = mid; } else { lo = mid; }
    }
    m.t = hi;
  }
  return m;
}

// The page behind the canvas: premultiplied colour over an opaque backdrop.
fn over(c: vec4f) -> vec4f {
  return vec4f(c.rgb + params.backdrop * (1.0 - c.a), 1.0);
}

fn screenRay(s: vec2f) -> vec3f { return toObject(normalize(vec3f(s, -CAM))); }

fn shade(surfaceNormal: vec3f, view: vec3f, spread: f32, position: vec3f) -> vec3f {
  // Liquid mode ripples the faces and adds coloured studio lights; scaling
  // `liquid` toward 0 leaves plain polished chrome.
  let flow = vec2f(
    sin(position.x * 9.0 + position.y * 5.0 + params.time * 0.65)
      + 0.45 * sin(position.y * 15.0 - params.time * 0.43),
    cos(position.y * 8.0 - position.x * 6.0 + params.time * 0.52)
      + 0.4 * sin(position.x * 14.0 + params.time * 0.38)
  );
  let edgeUv = clamp(vec2f(position.x, -position.y) / params.scale + 0.5, vec2f(0.0), vec2f(1.0));
  let edgeDistance = textureSampleLevel(field, samp, edgeUv, 0.0).r;
  let faceMotion = smoothstep(0.002, 0.025, -edgeDistance);
  let n = normalize(surfaceNormal + vec3f(flow * 0.035 * params.liquid * faceMotion, 0.0));
  // A slightly different normal per channel splits highlights into a thin
  // chromatic fringe.
  let k = params.dispersion;
  let rr = reflect(view, normalize(n * vec3f(1.0 + k, 1.0 + k, 1.0)));
  let rg = reflect(view, n);
  let rb = reflect(view, normalize(n * vec3f(1.0 - k, 1.0 - k, 1.0)));
  let reflectionSpread = spread + (1.0 - faceMotion) * 1.5 * params.liquid;
  var col = vec3f(env(rr, reflectionSpread).r, env(rg, reflectionSpread).g, env(rb, reflectionSpread).b);
  let lightDirection = studioDir(rg);
  let key = pow(max(dot(lightDirection, normalize(vec3f(-0.35, 0.65, 0.68))), 0.0), 12.0);
  let strip = pow(max(dot(lightDirection, normalize(vec3f(0.72, 0.25, 0.65))), 0.0), 90.0);
  let violet = pow(max(dot(lightDirection, normalize(vec3f(-0.7, -0.12, 0.7))), 0.0), 65.0);
  let gold = pow(max(dot(lightDirection, normalize(vec3f(0.3, -0.68, 0.67))), 0.0), 85.0);
  let softboxAlignment = max(dot(lightDirection, normalize(vec3f(-0.22, 0.3, 0.93))), 0.0);
  let softbox = pow(softboxAlignment, 12.0);
  let glint = pow(softboxAlignment, 160.0);
  let sparkleLight = normalize(vec3f(-0.22, 0.3, 0.93));
  let sparkleRight = normalize(cross(sparkleLight, vec3f(0.0, 1.0, 0.0)));
  let sparkleUp = cross(sparkleRight, sparkleLight);
  let sparkleUv = vec2f(dot(lightDirection, sparkleRight), dot(lightDirection, sparkleUp));
  let sparkleRays = (
    exp(-abs(sparkleUv.x) * 16.0 - sparkleUv.y * sparkleUv.y * 6000.0)
    + exp(-sparkleUv.x * sparkleUv.x * 6000.0 - abs(sparkleUv.y) * 16.0)
  ) * smoothstep(0.93, 0.99, softboxAlignment);
  let shimmer = 0.85 + 0.15 * sin(params.time * 2.2 + position.x * 13.0 + position.y * 9.0);
  let sparkle = (pow(softboxAlignment, 720.0) * 0.7 + sparkleRays * 0.3) * shimmer;
  col += (
    vec3f(0.96, 0.98, 1.0) * key * 1.25
    + vec3f(0.98, 0.99, 1.0) * (softbox * 0.65 + glint * 1.6)
    + vec3f(0.96, 0.98, 1.0) * sparkle
    + vec3f(0.32, 0.58, 1.0) * strip * 2.0
    + vec3f(0.72, 0.78, 1.0) * violet * 0.35
    + vec3f(1.0, 0.61, 0.24) * gold * 1.35
  ) * params.liquid;
  return col * mix(1.08, 0.82, smoothstep(0.6, 1.0, abs(dot(n, view))));
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var s = vec2f(uv.x - 0.5, 0.5 - uv.y);
  if (params.aspect > 1.0) { s.x *= params.aspect; } else { s.y /= params.aspect; }
  // frame > 1 leaves room around the logo: the short side spans `frame` logo widths.
  s *= params.frame;
  let px = vec2f(dpdx(s.x), dpdy(s.y));

  let ro = toObject(vec3f(0.0, 0.0, CAM));
  var rd = screenRay(s);
  var m = march(ro, rd);
  var alpha = select(1.0 - smoothstep(0.0, params.pixel * 1.2, m.closest), 1.0, m.hit);
  // The thin slab's outline is hard on the inside: a centre ray either hits or
  // it doesn't, which stair-steps long shallow spike edges. Pixels near the
  // outline take coverage from four rotated-grid rays instead.
  let edge = select((m.closest < params.pixel * 1.5), (scene(ro + rd * m.t).y > -params.pixel * 1.5), m.hit);
  if (edge) {
    var offsets = array(vec2f(0.125, 0.375), vec2f(-0.375, 0.125), vec2f(-0.125, -0.375), vec2f(0.375, -0.125));
    var covered = 0.0;
    for (var k = 0; k < 4; k++) {
      let srd = screenRay(s + offsets[k] * px);
      let sm = march(ro, srd);
      covered += select(1.0 - smoothstep(0.0, params.pixel * 0.5, sm.closest), 1.0, sm.hit);
      // Shade a fringe pixel from a ray that touched the surface, not from the
      // empty space beside it.
      if (sm.hit && !m.hit) { m = sm; rd = srd; }
    }
    alpha = covered * 0.25;
  }
  // Before the reveal front passes, the logo is flat ink, like the SVG it
  // replaces on the page.
  let logoUv = vec2f(s.x, -s.y) / params.scale + 0.5;
  let flatDistance = textureSampleLevel(field, samp, clamp(logoUv, vec2f(0.0), vec2f(1.0)), 0.0).r
    + length(max(abs(logoUv - 0.5) - 0.5, vec2f(0.0)));
  let flatAlpha = 1.0 - smoothstep(-params.pixel, params.pixel, flatDistance);
  let ripple = sin(logoUv.x * 12.0 + logoUv.y * 7.0) * 0.045
    + sin(logoUv.x * 25.0 - logoUv.y * 11.0) * 0.025;
  let front = params.reveal * 1.6 - 0.3;
  let diagonal = (logoUv.x + logoUv.y) * 0.5;
  let chrome = smoothstep(diagonal + ripple - 0.22, diagonal + ripple + 0.22, front);
  let flat = vec4f(vec3f(params.flatInk) * flatAlpha, flatAlpha);
  if (alpha <= 0.0) { return over(flat * (1.0 - chrome)); }

  let t = select(m.tClosest, m.t, m.hit);
  let p = ro + rd * t;
  let view = toWorld(rd);
  // Specular anti-aliasing. A thin spike's crest turns the normal through a
  // bright softbox in less than a pixel, so one normal per pixel catches it
  // only now and then. Shade four sub-pixel normals, and blur each by how far
  // the normal still turns within its share of the pixel.
  let footprint = params.pixel * t / CAM;
  let side = normalize(cross(rd, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-5, 0.0, 0.0));
  let up = cross(side, rd);
  var offsets = array(vec2f(0.125, 0.375), vec2f(-0.375, 0.125), vec2f(-0.125, -0.375), vec2f(0.375, -0.125));
  var normals: array<vec3f, 4>;
  for (var i = 0; i < 4; i++) {
    normals[i] = normalAt(p + (side * offsets[i].x + up * offsets[i].y) * footprint);
  }
  // Opposite samples sit ~0.7px apart.
  let turn = max(length(normals[0] - normals[2]), length(normals[1] - normals[3])) / 0.7;
  let spread = turn * 326.0 * 0.5;
  var col = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    col += shade(toWorld(normals[i]), view, spread, p);
  }
  col *= 0.25 * params.exposure;
  col = col / (1.0 + col * 0.18);
  return over(mix(flat, vec4f(col * alpha, alpha), chrome));
}
