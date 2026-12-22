// Planet centred at zero. Distances in km; scattering = extinction in inverse km.
export struct NishitaAtmosphere {
  ground: f32,
  top: f32,
  heights: vec2f, // molecular, aerosol
  rayleigh: vec3f,
  mie: f32,
  g: f32,
}

export fn nishitaEarth() -> NishitaAtmosphere {
  return NishitaAtmosphere(6360.0, 6460.0, vec2f(8.0, 1.2), vec3f(0.0058, 0.0135, 0.0331), 0.004, 0.8);
}

// Unit directions towards the scene and the sun. Returns linear RGB per unit solar irradiance.
export fn nishitaSingleScatter(origin: vec3f, direction: vec3f, sun: vec3f, air: NishitaAtmosphere,
                       viewSteps: u32, sunSteps: u32) -> vec3f {
  let ground2 = air.ground * air.ground;
  let top2 = air.top * air.top;
  if (viewSteps == 0u || sunSteps == 0u || dot(origin, origin) < ground2) { return vec3f(0.0); }
  let mid = -dot(origin, direction);
  let closest = origin + mid * direction;
  let r2 = dot(closest, closest);
  if (r2 >= top2) { return vec3f(0.0); }
  let halfChord = sqrt(top2 - r2);
  let start = max(0.0, mid - halfChord);
  var end = mid + halfChord;
  if (mid > 0.0 && r2 < ground2) { end = mid - sqrt(ground2 - r2); }
  if (end <= start) { return vec3f(0.0); }

  // Eqs. 1 and 5 divided by 4 pi to integrate to one over solid angle.
  let mu = clamp(dot(direction, sun), -1.0, 1.0);
  let g2 = air.g * air.g;
  let rayleighPhase = 3.0 * (1.0 + mu * mu) / (16.0 * 3.14159265);
  let miePhase = rayleighPhase * 2.0 * (1.0 - g2) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * air.g * mu, 1.5));
  let dt = (end - start) / f32(viewSteps);
  var column = vec2f(0.0);
  var radiance = vec3f(0.0);
  for (var i = 0u; i < viewSteps; i++) {
    let p = origin + (start + (f32(i) + 0.5) * dt) * direction;
    let cell = dt * exp(vec2f(air.ground - length(p)) / air.heights);
    // The view path ends halfway through this cell. Shadowed cells still attenuate later light.
    var paths = column + 0.5 * cell;
    column += cell;
    let t = -dot(p, sun);
    let nearest = p + t * sun;
    let d2 = dot(nearest, nearest);
    if (t > 0.0 && d2 < ground2) { continue; }
    let ds = (t + sqrt(max(0.0, top2 - d2))) / f32(sunSteps);
    for (var j = 0u; j < sunSteps; j++) {
      let q = p + (f32(j) + 0.5) * ds * sun;
      paths += ds * exp(vec2f(air.ground - length(q)) / air.heights);
    }
    let tau = air.rayleigh * paths.x + air.mie * paths.y;
    let source = air.rayleigh * rayleighPhase * cell.x + air.mie * miePhase * cell.y;
    radiance += source * exp(-tau);
  }
  return radiance;
}
