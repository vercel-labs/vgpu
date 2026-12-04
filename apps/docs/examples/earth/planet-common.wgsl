// Deterministic procedural helpers shared by the bake and live shaders.

import { pcg3d, unitFloat } from "@vgpu/wgsl-std/hash";

export const PI: f32 = 3.141592653589793;

fn latticeGradient(cell: vec3i) -> vec3f {
  let index = pcg3d(bitcast<vec3u>(cell)).x % 12u;
  switch (index) {
    case 0u: { return vec3f(1.0, 1.0, 0.0); }
    case 1u: { return vec3f(-1.0, 1.0, 0.0); }
    case 2u: { return vec3f(1.0, -1.0, 0.0); }
    case 3u: { return vec3f(-1.0, -1.0, 0.0); }
    case 4u: { return vec3f(1.0, 0.0, 1.0); }
    case 5u: { return vec3f(-1.0, 0.0, 1.0); }
    case 6u: { return vec3f(1.0, 0.0, -1.0); }
    case 7u: { return vec3f(-1.0, 0.0, -1.0); }
    case 8u: { return vec3f(0.0, 1.0, 1.0); }
    case 9u: { return vec3f(0.0, -1.0, 1.0); }
    case 10u: { return vec3f(0.0, 1.0, -1.0); }
    default: { return vec3f(0.0, -1.0, -1.0); }
  }
}

fn quinticFade(t: vec3f) -> vec3f {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

export fn perlin3(position: vec3f) -> f32 {
  let base = floor(position);
  let cell = vec3i(base);
  let f = position - base;
  let w = quinticFade(f);

  let n000 = dot(latticeGradient(cell + vec3i(0, 0, 0)), f - vec3f(0.0, 0.0, 0.0));
  let n100 = dot(latticeGradient(cell + vec3i(1, 0, 0)), f - vec3f(1.0, 0.0, 0.0));
  let n010 = dot(latticeGradient(cell + vec3i(0, 1, 0)), f - vec3f(0.0, 1.0, 0.0));
  let n110 = dot(latticeGradient(cell + vec3i(1, 1, 0)), f - vec3f(1.0, 1.0, 0.0));
  let n001 = dot(latticeGradient(cell + vec3i(0, 0, 1)), f - vec3f(0.0, 0.0, 1.0));
  let n101 = dot(latticeGradient(cell + vec3i(1, 0, 1)), f - vec3f(1.0, 0.0, 1.0));
  let n011 = dot(latticeGradient(cell + vec3i(0, 1, 1)), f - vec3f(0.0, 1.0, 1.0));
  let n111 = dot(latticeGradient(cell + vec3i(1, 1, 1)), f - vec3f(1.0, 1.0, 1.0));

  let x00 = mix(n000, n100, w.x);
  let x10 = mix(n010, n110, w.x);
  let x01 = mix(n001, n101, w.x);
  let x11 = mix(n011, n111, w.x);
  return mix(mix(x00, x10, w.y), mix(x01, x11, w.y), w.z);
}

fn octaveRotation() -> mat3x3f {
  return mat3x3f(
    vec3f(0.00, 0.80, 0.60),
    vec3f(-0.80, 0.36, -0.48),
    vec3f(-0.60, -0.48, 0.64),
  );
}

export fn fbm3(position: vec3f, octaves: i32) -> f32 {
  let rotation = octaveRotation();
  var point = position;
  var sum = 0.0;
  var amplitude = 0.5;
  var total = 0.0;
  for (var i = 0; i < octaves; i = i + 1) {
    sum = sum + amplitude * perlin3(point);
    total = total + amplitude;
    amplitude = amplitude * 0.5;
    point = rotation * point * 2.0;
  }
  return sum / max(total, 1.0e-6);
}

export fn ridged3(position: vec3f, octaves: i32) -> f32 {
  let rotation = octaveRotation();
  var point = position;
  var sum = 0.0;
  var amplitude = 0.5;
  var total = 0.0;
  for (var i = 0; i < octaves; i = i + 1) {
    let ridge = 1.0 - abs(perlin3(point));
    sum = sum + amplitude * ridge * ridge;
    total = total + amplitude;
    amplitude = amplitude * 0.5;
    point = rotation * point * 2.0;
  }
  return sum / max(total, 1.0e-6);
}

export fn fbmVector(position: vec3f, octaves: i32) -> vec3f {
  return vec3f(
    fbm3(position, octaves),
    fbm3(position + vec3f(37.19, 11.73, 5.41), octaves),
    fbm3(position + vec3f(-13.07, 71.31, 29.83), octaves),
  );
}

export fn equirectDirection(uv: vec2f) -> vec3f {
  let theta = uv.y * PI;
  let phi = uv.x * 2.0 * PI;
  let ring = sin(theta);
  return vec3f(ring * cos(phi), cos(theta), ring * sin(phi));
}

export fn valueRemap(value: f32, inMin: f32, inMax: f32, outMin: f32, outMax: f32) -> f32 {
  let span = inMax - inMin;
  if (span == 0.0) {
    return outMin;
  }
  return outMin + (outMax - outMin) * (value - inMin) / span;
}

export fn saturate(value: f32) -> f32 {
  return clamp(value, 0.0, 1.0);
}

export fn belt(value: f32, center: f32, width: f32) -> f32 {
  return 1.0 - smoothstep(0.0, width, abs(value - center));
}

export fn degrees(value: f32) -> f32 {
  return value * PI / 180.0;
}

// Returns (longitude east-positive, latitude) in radians; longitude 0 faces +X and east is toward -Z.
export fn geographic(direction: vec3f) -> vec2f {
  return vec2f(-atan2(direction.z, direction.x), asin(clamp(direction.y, -1.0, 1.0)));
}

fn plate(longitude: f32, latitude: f32, centerLon: f32, centerLat: f32, radiusLon: f32, radiusLat: f32, rotation: f32) -> f32 {
  let deltaLon = atan2(sin(longitude - centerLon), cos(longitude - centerLon));
  let deltaLat = latitude - centerLat;
  let cosine = cos(rotation);
  let sine = sin(rotation);
  let x = (cosine * deltaLon + sine * deltaLat) / radiusLon;
  let y = (-sine * deltaLon + cosine * deltaLat) / radiusLat;
  return 1.0 - smoothstep(0.86, 1.0, sqrt(x * x + y * y));
}

// Continent silhouettes from longitude/latitude plates; noise only roughens the shoreline.
fn continents(longitude: f32, latitude: f32) -> f32 {
  var land = 0.0;
  land = max(land, plate(longitude, latitude, degrees(18.0), degrees(6.0), degrees(22.0), degrees(26.0), degrees(-8.0)));
  land = max(land, plate(longitude, latitude, degrees(-4.0), degrees(10.0), degrees(16.0), degrees(12.0), degrees(18.0)));
  land = max(land, plate(longitude, latitude, degrees(26.0), degrees(-22.0), degrees(11.0), degrees(16.0), degrees(10.0)));
  land = max(land, plate(longitude, latitude, degrees(42.0), degrees(8.0), degrees(8.0), degrees(7.0), degrees(-24.0)));
  land = max(land, plate(longitude, latitude, degrees(10.0), degrees(50.0), degrees(18.0), degrees(11.0), degrees(-8.0)));
  land = max(land, plate(longitude, latitude, degrees(16.0), degrees(64.0), degrees(10.0), degrees(8.0), degrees(12.0)));
  land = max(land, plate(longitude, latitude, degrees(90.0), degrees(52.0), degrees(46.0), degrees(16.0), degrees(-4.0)));
  land = max(land, plate(longitude, latitude, degrees(110.0), degrees(32.0), degrees(28.0), degrees(12.0), degrees(8.0)));
  land = max(land, plate(longitude, latitude, degrees(152.0), degrees(62.0), degrees(18.0), degrees(9.0), degrees(8.0)));
  land = max(land, plate(longitude, latitude, degrees(44.0), degrees(25.0), degrees(10.0), degrees(9.0), degrees(-8.0)));
  land = max(land, plate(longitude, latitude, degrees(78.0), degrees(18.0), degrees(8.0), degrees(14.0), degrees(-14.0)));
  land = max(land, plate(longitude, latitude, degrees(104.0), degrees(16.0), degrees(8.0), degrees(11.0), degrees(22.0)));
  land = max(land, plate(longitude, latitude, degrees(118.0), degrees(-3.0), degrees(14.0), degrees(4.0), degrees(-10.0)));
  land = max(land, plate(longitude, latitude, degrees(138.0), degrees(37.0), degrees(4.0), degrees(11.0), degrees(18.0)));
  land = max(land, plate(longitude, latitude, degrees(-112.0), degrees(50.0), degrees(22.0), degrees(18.0), degrees(-16.0)));
  land = max(land, plate(longitude, latitude, degrees(-84.0), degrees(40.0), degrees(14.0), degrees(16.0), degrees(8.0)));
  land = max(land, plate(longitude, latitude, degrees(-100.0), degrees(66.0), degrees(22.0), degrees(7.0), degrees(0.0)));
  land = max(land, plate(longitude, latitude, degrees(-152.0), degrees(64.0), degrees(14.0), degrees(7.0), degrees(-28.0)));
  land = max(land, plate(longitude, latitude, degrees(-42.0), degrees(73.0), degrees(11.0), degrees(13.0), degrees(18.0)));
  land = max(land, plate(longitude, latitude, degrees(-102.0), degrees(23.0), degrees(10.0), degrees(7.0), degrees(-18.0)));
  land = max(land, plate(longitude, latitude, degrees(-86.0), degrees(12.0), degrees(11.0), degrees(4.0), degrees(30.0)));
  land = max(land, plate(longitude, latitude, degrees(-64.0), degrees(-4.0), degrees(16.0), degrees(14.0), degrees(-10.0)));
  land = max(land, plate(longitude, latitude, degrees(-64.0), degrees(-30.0), degrees(9.0), degrees(16.0), degrees(-12.0)));
  land = max(land, plate(longitude, latitude, degrees(134.0), degrees(-25.0), degrees(16.0), degrees(11.0), degrees(-8.0)));
  land = max(land, plate(longitude, latitude, degrees(46.0), degrees(-19.0), degrees(3.5), degrees(7.0), degrees(16.0)));
  land = max(land, saturate((degrees(-68.0) - latitude) / degrees(10.0)));

  var sea = 0.0;
  sea = max(sea, plate(longitude, latitude, degrees(15.0), degrees(36.0), degrees(16.0), degrees(4.5), degrees(-10.0)));
  sea = max(sea, plate(longitude, latitude, degrees(-84.0), degrees(60.0), degrees(8.0), degrees(6.0), degrees(10.0)));
  sea = max(sea, plate(longitude, latitude, degrees(-90.0), degrees(25.0), degrees(7.0), degrees(5.0), degrees(0.0)));
  sea = max(sea, plate(longitude, latitude, degrees(20.0), degrees(58.0), degrees(5.0), degrees(3.5), degrees(12.0)));
  sea = max(sea, plate(longitude, latitude, degrees(39.0), degrees(18.0), degrees(2.2), degrees(6.5), degrees(14.0)));
  return saturate(land - sea);
}

const SEA_LEVEL: f32 = 0.33;

export fn elevation(direction: vec3f) -> f32 {
  let warp = fbmVector(direction * 1.35 + vec3f(4.7, -2.3, 8.1), 2) * 0.05;
  let shaped = normalize(direction + warp);
  let geo = geographic(shaped);
  let longitude = geo.x + fbm3(shaped * 1.7 + vec3f(12.0, -3.0, 4.0), 3) * degrees(12.0);
  let latitude = geo.y + fbm3(shaped * 1.7 + vec3f(-6.0, 9.0, 2.0), 3) * degrees(8.0);
  var mass = continents(longitude, latitude);
  let shore = saturate(1.0 - abs(mass - 0.5) * 2.6);
  let coast = fbm3(shaped * 11.0 + vec3f(-7.0, 3.4, 11.0), 4);
  mass = saturate(mass + coast * 0.62 * shore);

  let inland = saturate(valueRemap(mass, 0.62, 0.92, 0.0, 1.0));
  let andes = plate(longitude, latitude, degrees(-70.0), degrees(-18.0), degrees(4.5), degrees(30.0), degrees(-16.0));
  let rockies = plate(longitude, latitude, degrees(-116.0), degrees(46.0), degrees(6.0), degrees(22.0), degrees(-12.0));
  let himalayas = plate(longitude, latitude, degrees(82.0), degrees(32.0), degrees(18.0), degrees(4.0), degrees(-8.0));
  let atlas = plate(longitude, latitude, degrees(3.0), degrees(32.0), degrees(12.0), degrees(3.0), degrees(-6.0));
  let ranges = max(max(andes, rockies), max(himalayas, atlas));
  let grain = ridged3(shaped * 6.0 + vec3f(8.0, -3.0, 14.0), 4);
  return mass * 0.72 + inland * (ranges * 0.38 + grain * 0.10) - SEA_LEVEL;
}
