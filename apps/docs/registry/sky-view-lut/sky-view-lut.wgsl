// Physically based clear sky: S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere
// Rendering Technique", EGSR 2020. Extracted from apps/docs/registry/examples/atmosphere/ (MIT), reduced to
// the transmittance, multi-scattering and sky-view tables.
//
// Pure module: no bindings, no entry points. Inside it distances are kilometres with the planet
// centre at the origin and y up; the observer stands at (0, observerHeight, 0). Directions are unit
// vectors; `direction` points from the observer out into the sky and `sunDirection` towards the sun.
// Radiance is relative to `sunIlluminance`; every output is linear.

export const SKY_VIEW_LUT_PI: f32 = 3.14159265358979;
// Samples of the planet-shadow test start this far (km) above the sample point.
export const SKY_VIEW_LUT_PLANET_RADIUS_OFFSET: f32 = 0.01;
export const SKY_VIEW_LUT_MULTI_SCATTER_SIZE: f32 = 32.0;
export const SKY_VIEW_LUT_SKY_VIEW_WIDTH: f32 = 192.0;
export const SKY_VIEW_LUT_SKY_VIEW_HEIGHT: f32 = 108.0;

// 128 bytes, eight rows of vec3f + f32. The caller's uniform; `skyViewLutUniform(sky)` fills it.
export struct SkyViewLut {
  rayleighScattering: vec3f, rayleighScaleHeight: f32,
  mieScattering: vec3f, mieScaleHeight: f32,
  mieAbsorption: vec3f, mieG: f32,
  ozoneAbsorption: vec3f, ozoneCenter: f32,
  groundAlbedo: vec3f, ozoneWidth: f32,
  sunIlluminance: vec3f, groundRadius: f32,
  sunDirection: vec3f, atmosphereRadius: f32,
  // Km from the planet centre: groundRadius + altitude / 1000.
  observerHeight: f32, sunAngularRadius: f32, _pad0: f32, _pad1: f32,
}

// Scattering and extinction coefficients (per km) at one point.
export struct SkyViewLutMediumSample { scattering: vec3f, extinction: vec3f, mie: vec3f, rayleigh: vec3f }
// Result of one integration along a ray: in-scattered luminance, transmittance to the ray's end, and
// the fraction of light scattered once (the ratio of the multiple-scattering series).
export struct SkyViewLutIntegration { luminance: vec3f, transmittance: vec3f, scatteredFraction: vec3f }
export struct SkyViewLutSkyViewParams { viewZenithCos: f32, lightViewCos: f32 }
export struct SkyViewLutTransmittanceParams { viewHeight: f32, viewZenithCos: f32 }

// ---------------------------------------------------------------------------------------------
// What an experience calls.

// Radiance of the sky seen along unit world `direction`, without the sun disc. Below the horizon
// only the air between the observer and the ground: cover it, or clamp direction.y to 0 first.
export fn skyViewLutLuminance(sky: SkyViewLut, skyView: texture_2d<f32>, samp: sampler, direction: vec3f) -> vec3f {
  let hitsGround = skyViewLutRaySphereRadial(sky.observerHeight, direction.y, sky.groundRadius) >= 0.0;
  let lightViewCos = skyViewLutHorizontalCos(direction, sky.sunDirection);
  let uv = skyViewLutSkyViewUv(sky, sky.observerHeight, direction.y, lightViewCos, hitsGround);
  return textureSampleLevel(skyView, samp, uv, 0.0).rgb;
}

// Radiance of the sun disc along `direction`: sunIlluminance * T / solidAngle inside the disc,
// smoothed over the outer 10% of its radius, 0 outside and 0 below the horizon. Not clamped.
export fn skyViewLutSunDisc(sky: SkyViewLut, transmittance: texture_2d<f32>, samp: sampler, direction: vec3f) -> vec3f {
  if (skyViewLutRaySphereRadial(sky.observerHeight, direction.y, sky.groundRadius) >= 0.0) { return vec3f(0.0); }
  let a = sky.sunAngularRadius;
  let edge = smoothstep(cos(a), cos(0.9 * a), dot(direction, sky.sunDirection));
  // 2 pi (1 - cos a), written as 4 pi sin^2(a / 2): 1 - cos a loses most of its f32 digits.
  let halfSin = sin(0.5 * a);
  let solidAngle = 4.0 * SKY_VIEW_LUT_PI * halfSin * halfSin;
  let t = skyViewLutTransmittance(sky, transmittance, samp, sky.observerHeight, direction.y);
  return sky.sunIlluminance * t * (edge / solidAngle);
}

// Sunlight reaching the observer, per unit area facing the sun. Fades out as the disc sets: half
// when its centre is on the horizon, 0 once the whole disc is below it.
export fn skyViewLutSunLight(sky: SkyViewLut, transmittance: texture_2d<f32>, samp: sampler) -> vec3f {
  let r0 = sky.observerHeight;
  let rg = sky.groundRadius;
  // Cosine of the horizon's zenith angle.
  let muH = -sqrt(max(0.0, (r0 - rg) * (r0 + rg))) / r0;
  let a = sky.sunAngularRadius;
  let visible = smoothstep(muH - a, muH + a, sky.sunDirection.y);
  let t = skyViewLutTransmittance(sky, transmittance, samp, r0, max(sky.sunDirection.y, muH));
  return sky.sunIlluminance * t * visible;
}

// Mean sky radiance of five directions (the zenith and four 30 degrees above the horizon, every
// 90 degrees of azimuth from the sun's): the sky irradiance on a horizontal surface over pi, without
// the sun. Five lookups: call it per vertex or once per frame.
export fn skyViewLutAmbient(sky: SkyViewLut, skyView: texture_2d<f32>, samp: sampler) -> vec3f {
  let horizontal = vec2f(sky.sunDirection.x, sky.sunDirection.z);
  let lengthSquared = dot(horizontal, horizontal);
  var forward = vec2f(1.0, 0.0);
  if (lengthSquared >= 1e-12) { forward = horizontal / sqrt(lengthSquared); }
  let side = vec2f(-forward.y, forward.x);
  let c = 0.8660254037844386; // cos 30 degrees
  let s = 0.5;                // sin 30 degrees
  var sum = skyViewLutLuminance(sky, skyView, samp, vec3f(0.0, 1.0, 0.0));
  sum += skyViewLutLuminance(sky, skyView, samp, vec3f(c * forward.x, s, c * forward.y));
  sum += skyViewLutLuminance(sky, skyView, samp, vec3f(c * side.x, s, c * side.y));
  sum += skyViewLutLuminance(sky, skyView, samp, vec3f(-c * forward.x, s, -c * forward.y));
  sum += skyViewLutLuminance(sky, skyView, samp, vec3f(-c * side.x, s, -c * side.y));
  return sum * 0.2;
}

// NOT physical: an artistic fade of a distant surface into the sky just above the horizon, so a sea
// does not end in a hard line. `direction` points from the eye to the surface point (unit);
// `halfDistance` is the distance in metres at which half of `surface` has been replaced: the sky
// takes 1 - 2^(-distance / halfDistance) of the result. Returns `surface` unchanged when
// `distance <= 0` or `halfDistance <= 0`. A `direction` with no horizontal part (length under 1e-6)
// fades towards the sun's azimuth, as skyViewLutLuminance reads such a direction (+x when the sun
// has none either). Aerial perspective is not this: see the README.
export fn skyViewLutHorizonBlend(sky: SkyViewLut, skyView: texture_2d<f32>, samp: sampler, surface: vec3f, direction: vec3f, distance: f32, halfDistance: f32) -> vec3f {
  if (distance <= 0.0 || halfDistance <= 0.0) { return surface; }
  var towards = vec3f(direction.x, 0.003, direction.z);
  let sun = vec2f(sky.sunDirection.x, sky.sunDirection.z);
  let sunSquared = dot(sun, sun);
  if (direction.x * direction.x + direction.z * direction.z < 1e-12) {
    if (sunSquared >= 1e-12) {
      towards = vec3f(sun.x, 0.0, sun.y) * inverseSqrt(sunSquared) + vec3f(0.0, 0.003, 0.0);
    } else {
      towards = vec3f(1.0, 0.003, 0.0);
    }
  }
  let horizon = skyViewLutLuminance(sky, skyView, samp, normalize(towards));
  return mix(surface, horizon, 1.0 - exp2(-distance / halfDistance));
}

// ---------------------------------------------------------------------------------------------
// What the passes use.

// Cosine between the horizontal parts of `a` and `b`; 1 when either has (almost) none.
export fn skyViewLutHorizontalCos(a: vec3f, b: vec3f) -> f32 {
  let ha = vec2f(a.x, a.z);
  let hb = vec2f(b.x, b.z);
  let la = dot(ha, ha);
  let lb = dot(hb, hb);
  if (la < 1e-12 || lb < 1e-12) { return 1.0; }
  return clamp(dot(ha, hb) / sqrt(la * lb), -1.0, 1.0);
}

// Nearest non-negative distance along unit `dir` from `origin` to the sphere of `radius` centred at
// the origin, or -1 when the ray misses it. Written to keep its digits in f32: c = (r - R)(r + R)
// instead of r^2 - R^2 (both about 4e7 here), and the near root as c / q instead of -b - sqrt(...).
export fn skyViewLutRaySphere(origin: vec3f, dir: vec3f, radius: f32) -> f32 {
  let r = length(origin);
  let b = dot(dir, origin);
  let c = (r - radius) * (r + radius);
  let delta = b * b - c;
  if (delta < 0.0) { return -1.0; }
  let root = sqrt(delta);
  let q = -(b + select(-root, root, b >= 0.0));
  if (q == 0.0) { return 0.0; }
  let sol0 = q;
  let sol1 = c / q;
  if (sol0 < 0.0 && sol1 < 0.0) { return -1.0; }
  if (sol0 < 0.0) { return max(0.0, sol1); }
  if (sol1 < 0.0) { return max(0.0, sol0); }
  return max(0.0, min(sol0, sol1));
}

// The same distance for a ray from a point at radius `r` km on the y axis (the observer), with
// `cosZenith` = dir.y. `r` is passed instead of taken as length(origin): near the planet's radius,
// length(vec3f(0, r, 0)) can come back one f32 step (0.49 m) off at about a quarter of heights, which
// moves a ground hit seen from a few metres up by 15 to 35%.
export fn skyViewLutRaySphereRadial(r: f32, cosZenith: f32, radius: f32) -> f32 {
  let b = r * cosZenith;
  let c = (r - radius) * (r + radius);
  let delta = b * b - c;
  if (delta < 0.0) { return -1.0; }
  let root = sqrt(delta);
  let q = -(b + select(-root, root, b >= 0.0));
  if (q == 0.0) { return 0.0; }
  let sol0 = q;
  let sol1 = c / q;
  if (sol0 < 0.0 && sol1 < 0.0) { return -1.0; }
  if (sol0 < 0.0) { return max(0.0, sol1); }
  if (sol1 < 0.0) { return max(0.0, sol0); }
  return max(0.0, min(sol0, sol1));
}

export fn skyViewLutMedium(sky: SkyViewLut, position: vec3f) -> SkyViewLutMediumSample {
  let h = max(0.0, length(position) - sky.groundRadius);
  let rayleighDensity = exp(-h / sky.rayleighScaleHeight);
  let mieDensity = exp(-h / sky.mieScaleHeight);
  let ozoneDensity = max(0.0, 1.0 - abs(h - sky.ozoneCenter) / sky.ozoneWidth);
  var medium: SkyViewLutMediumSample;
  medium.mie = sky.mieScattering * mieDensity;
  medium.rayleigh = sky.rayleighScattering * rayleighDensity;
  medium.scattering = medium.mie + medium.rayleigh;
  medium.extinction = medium.scattering + sky.mieAbsorption * mieDensity + sky.ozoneAbsorption * ozoneDensity;
  return medium;
}

// cosTheta = dot(dir, sunDir): 1 looking straight at the sun.
export fn skyViewLutRayleighPhase(cosTheta: f32) -> f32 {
  return 3.0 / (16.0 * SKY_VIEW_LUT_PI) * (1.0 + cosTheta * cosTheta);
}

// Cornette-Shanks; forward scattering peaks at cosTheta = 1.
export fn skyViewLutMiePhase(g: f32, cosTheta: f32) -> f32 {
  let g2 = g * g;
  let denom = 1.0 + g2 - 2.0 * g * cosTheta;
  return 3.0 / (8.0 * SKY_VIEW_LUT_PI) * ((1.0 - g2) * (1.0 + cosTheta * cosTheta)) / ((2.0 + g2) * denom * sqrt(denom));
}

// Unit coordinate in [0, 1] to a coordinate that lands on the first and last texel centres.
export fn skyViewLutToSubUv(u: f32, resolution: f32) -> f32 { return (u + 0.5 / resolution) * (resolution / (resolution + 1.0)); }
export fn skyViewLutFromSubUv(u: f32, resolution: f32) -> f32 { return (u - 0.5 / resolution) * (resolution / (resolution - 1.0)); }

// Bruneton's parametrisation: u = distance to the top boundary, v = height. Used as is (no
// half-texel correction); u = 1 is the ray that grazes the ground.
export fn skyViewLutTransmittanceUv(sky: SkyViewLut, viewHeight: f32, viewZenithCos: f32) -> vec2f {
  let rg = sky.groundRadius;
  let rt = sky.atmosphereRadius;
  let h = sqrt(max(0.0, (rt - rg) * (rt + rg)));
  let rho = sqrt(max(0.0, (viewHeight - rg) * (viewHeight + rg)));
  let discriminant = viewHeight * viewHeight * (viewZenithCos * viewZenithCos - 1.0) + rt * rt;
  let d = max(0.0, -viewHeight * viewZenithCos + sqrt(max(0.0, discriminant)));
  let dMin = rt - viewHeight;
  let dMax = rho + h;
  return vec2f((d - dMin) / (dMax - dMin), rho / h);
}

// Inverse of skyViewLutTransmittanceUv, for the texel at `uv`.
export fn skyViewLutTransmittanceParams(sky: SkyViewLut, uv: vec2f) -> SkyViewLutTransmittanceParams {
  let rg = sky.groundRadius;
  let rt = sky.atmosphereRadius;
  let h = sqrt((rt - rg) * (rt + rg));
  let rho = h * uv.y;
  let viewHeight = sqrt(rho * rho + rg * rg);
  let dMin = rt - viewHeight;
  let dMax = rho + h;
  let d = dMin + uv.x * (dMax - dMin);
  var viewZenithCos = 1.0;
  if (d > 0.0) { viewZenithCos = (h * h - rho * rho - d * d) / (2.0 * viewHeight * d); }
  return SkyViewLutTransmittanceParams(viewHeight, clamp(viewZenithCos, -1.0, 1.0));
}

// Transmittance from height `viewHeight` (km from the centre) to the top of the atmosphere along
// the direction with zenith cosine `viewZenithCos`. Below the horizon it clamps to the grazing ray.
export fn skyViewLutTransmittance(sky: SkyViewLut, transmittance: texture_2d<f32>, samp: sampler, viewHeight: f32, viewZenithCos: f32) -> vec3f {
  return textureSampleLevel(transmittance, samp, skyViewLutTransmittanceUv(sky, viewHeight, viewZenithCos), 0.0).rgb;
}

// Psi(r, muS): multiple-scattering luminance for a unit sun. The published mapping (saturate then
// sub-uv), which is not the exact inverse of the table's texel mapping; kept on purpose.
export fn skyViewLutMultiScatter(sky: SkyViewLut, multiScatter: texture_2d<f32>, samp: sampler, viewHeight: f32, sunZenithCos: f32) -> vec3f {
  let uv = saturate(vec2f(sunZenithCos * 0.5 + 0.5, (viewHeight - sky.groundRadius) / (sky.atmosphereRadius - sky.groundRadius)));
  let sub = vec2f(
    skyViewLutToSubUv(uv.x, SKY_VIEW_LUT_MULTI_SCATTER_SIZE),
    skyViewLutToSubUv(uv.y, SKY_VIEW_LUT_MULTI_SCATTER_SIZE),
  );
  return textureSampleLevel(multiScatter, samp, sub, 0.0).rgb;
}

// Sky-view table lookup: latitude folded at the horizon (v = 0.5) so the horizon keeps most texels;
// u = 0 towards the sun's azimuth, u = 1 away from it.
export fn skyViewLutSkyViewUv(sky: SkyViewLut, viewHeight: f32, viewZenithCos: f32, lightViewCos: f32, hitsGround: bool) -> vec2f {
  let rg = sky.groundRadius;
  let vHorizon = sqrt(max(0.0, (viewHeight - rg) * (viewHeight + rg)));
  let beta = acos(clamp(vHorizon / viewHeight, -1.0, 1.0));
  let zenithHorizon = SKY_VIEW_LUT_PI - beta;
  let viewZenith = acos(clamp(viewZenithCos, -1.0, 1.0));
  var v = 0.0;
  if (!hitsGround) {
    v = 0.5 * (1.0 - sqrt(saturate(1.0 - viewZenith / zenithHorizon)));
  } else {
    v = 0.5 + 0.5 * sqrt(saturate((viewZenith - zenithHorizon) / beta));
  }
  let u = sqrt(saturate(0.5 - 0.5 * lightViewCos));
  return vec2f(skyViewLutToSubUv(u, SKY_VIEW_LUT_SKY_VIEW_WIDTH), skyViewLutToSubUv(v, SKY_VIEW_LUT_SKY_VIEW_HEIGHT));
}

// Inverse of skyViewLutSkyViewUv, for the texel at `uv`.
export fn skyViewLutSkyViewParams(sky: SkyViewLut, viewHeight: f32, uvIn: vec2f) -> SkyViewLutSkyViewParams {
  let uv = vec2f(
    skyViewLutFromSubUv(uvIn.x, SKY_VIEW_LUT_SKY_VIEW_WIDTH),
    skyViewLutFromSubUv(uvIn.y, SKY_VIEW_LUT_SKY_VIEW_HEIGHT),
  );
  let rg = sky.groundRadius;
  let vHorizon = sqrt(max(0.0, (viewHeight - rg) * (viewHeight + rg)));
  // Angle from straight down to the horizon.
  let beta = acos(clamp(vHorizon / viewHeight, -1.0, 1.0));
  let zenithHorizon = SKY_VIEW_LUT_PI - beta;
  var viewZenithCos = 0.0;
  if (uv.y < 0.5) {
    let coord = 1.0 - 2.0 * uv.y;
    viewZenithCos = cos(zenithHorizon * (1.0 - coord * coord));
  } else {
    let coord = uv.y * 2.0 - 1.0;
    viewZenithCos = cos(zenithHorizon + beta * coord * coord);
  }
  let lightViewCos = 1.0 - 2.0 * uv.x * uv.x;
  return SkyViewLutSkyViewParams(viewZenithCos, lightViewCos);
}

// One pass of Hillaire's integrator along the ray from `origin` (km) in unit `dir` to the nearest of
// the ground and the top of the atmosphere. `phases`: Rayleigh + Mie phases, else isotropic.
// `ground`: add the sunlit ground where the ray ends on it. `multi`: add the multi-scatter term read
// from `multiScatter` (any texture may be passed when false). Scales with sky.sunIlluminance.
export fn skyViewLutIntegrate(
  sky: SkyViewLut, origin: vec3f, dir: vec3f, sunDir: vec3f, sampleCount: u32,
  phases: bool, ground: bool, multi: bool,
  transmittance: texture_2d<f32>, multiScatter: texture_2d<f32>, samp: sampler,
) -> SkyViewLutIntegration {
  var result = SkyViewLutIntegration(vec3f(0.0), vec3f(1.0), vec3f(0.0));
  // Every caller passes an origin on the y axis (the observer, or a table's sample height): its radius
  // is then origin.y exactly, which length(origin) is not always (see skyViewLutRaySphereRadial).
  let onAxis = origin.x == 0.0 && origin.z == 0.0;
  let r = select(length(origin), abs(origin.y), onAxis);
  let cosZenith = select(dot(dir, origin) / r, dir.y * sign(origin.y), onAxis);
  let tBottom = skyViewLutRaySphereRadial(r, cosZenith, sky.groundRadius);
  let tTop = skyViewLutRaySphereRadial(r, cosZenith, sky.atmosphereRadius);
  var tMax = 0.0;
  if (tBottom < 0.0) {
    if (tTop < 0.0) { return result; }
    tMax = tTop;
  } else {
    tMax = tBottom;
    if (tTop > 0.0) { tMax = min(tTop, tBottom); }
  }
  let hitsGround = tBottom >= 0.0 && tMax >= tBottom;

  let cosTheta = dot(dir, sunDir);
  let phaseMie = skyViewLutMiePhase(sky.mieG, cosTheta);
  let phaseRayleigh = skyViewLutRayleighPhase(cosTheta);
  let isotropic = 1.0 / (4.0 * SKY_VIEW_LUT_PI);

  let dt = tMax / f32(sampleCount);
  var throughput = vec3f(1.0);
  var luminance = vec3f(0.0);
  var scatteredFraction = vec3f(0.0);
  for (var i = 0u; i < sampleCount; i++) {
    let t = (f32(i) + 0.3) * dt;
    let position = origin + t * dir;
    let medium = skyViewLutMedium(sky, position);
    let viewHeight = length(position);
    let up = position / viewHeight;
    let sunZenithCos = dot(sunDir, up);
    let sunTransmittance = skyViewLutTransmittance(sky, transmittance, samp, viewHeight, sunZenithCos);
    let planetShadow = select(1.0, 0.0, skyViewLutRaySphere(position + up * SKY_VIEW_LUT_PLANET_RADIUS_OFFSET, sunDir, sky.groundRadius) >= 0.0);
    var multiScattered = vec3f(0.0);
    if (multi) { multiScattered = skyViewLutMultiScatter(sky, multiScatter, samp, viewHeight, sunZenithCos); }
    var phaseTimesScattering = medium.scattering * isotropic;
    if (phases) { phaseTimesScattering = medium.mie * phaseMie + medium.rayleigh * phaseRayleigh; }
    let scattered = sky.sunIlluminance * (planetShadow * sunTransmittance * phaseTimesScattering + multiScattered * medium.scattering);
    let extinction = max(medium.extinction, vec3f(1e-7));
    let stepTransmittance = exp(-extinction * dt);
    // Energy-conserving step: integral of scattered * transmittance over the segment.
    luminance += throughput * (scattered - scattered * stepTransmittance) / extinction;
    scatteredFraction += throughput * (medium.scattering - medium.scattering * stepTransmittance) / extinction;
    throughput *= stepTransmittance;
  }

  if (ground && hitsGround) {
    let position = origin + tBottom * dir;
    let up = normalize(position);
    let sunZenithCos = dot(sunDir, up);
    let sunTransmittance = skyViewLutTransmittance(sky, transmittance, samp, sky.groundRadius, sunZenithCos);
    luminance += sky.sunIlluminance * sunTransmittance * throughput * max(sunZenithCos, 0.0) * sky.groundAlbedo / SKY_VIEW_LUT_PI;
  }

  result.luminance = luminance;
  result.transmittance = throughput;
  result.scatteredFraction = scatteredFraction;
  return result;
}
