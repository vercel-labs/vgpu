// Light inside a cloud of gas: shade from the sun and the sky, and the glow of the gas's own hot parts.
// Pure module: structs and functions.
//
// The cloud is a 3D texture the caller fills, the "medium": rgb is the light a metre of gas gives off
// (radiance per metre, the same in every direction), a its extinction per metre. The light texture has one
// texel per cell of a coarser grid over the same box: rgb is the average light arriving from the lamp and
// the sky, over all directions; a is the optical depth towards the sun.

export struct VolumeLightingBox {
  origin: vec3f, pad0: f32,
  extent: vec3f, pad1: f32,
  size: vec3f, pad2: f32,
  sunDirection: vec3f, sunReach: f32,
  sky: vec3f, steps: u32,
}

// A light standing for all the glowing parts of the gas. `power` is radiant intensity (per steradian),
// `radius` the spread of the glow around `position` in metres.
export struct VolumeLamp {
  position: vec3f, radius: f32,
  power: vec3f, pad: f32,
}

export fn volumeLightingUv(box: VolumeLightingBox, world: vec3f) -> vec3f {
  return (world - box.origin) / box.extent;
}

// Light from a lamp falling on a surface: multiply by albedo / pi. The lamp is a ball, not a point, so it
// never blows up at its centre and still lights a surface that turns slightly away from it.
export fn volumeLampIrradiance(lamp: VolumeLamp, world: vec3f, normal: vec3f) -> vec3f {
  let to = lamp.position - world;
  let d2 = dot(to, to);
  let r2 = lamp.radius * lamp.radius;
  let d = sqrt(d2 + 1e-12);
  let wrap = clamp(lamp.radius / d, 0.0, 1.0) * 0.5;
  let facing = clamp((dot(normal, to) / d + wrap) / (1.0 + wrap), 0.0, 1.0);
  return lamp.power * facing / (d2 + r2);
}

// Average light from a lamp over all directions, before anything blocks it.
export fn volumeLampFlux(lamp: VolumeLamp, world: vec3f) -> vec3f {
  let to = lamp.position - world;
  return lamp.power / (12.566370614 * (dot(to, to) + lamp.radius * lamp.radius));
}

// Henyey-Greenstein phase function, per steradian. cosine is 1 looking straight at the light.
export fn volumeLightingPhase(cosine: f32, g: f32) -> f32 {
  let k = 1.0 + g * g - 2.0 * g * cosine;
  return (1.0 - g * g) / (12.566370614 * k * sqrt(max(k, 1e-6)));
}

// Sunlight scattered towards the eye per unit of sun and of scattering, at optical depth `depth`.
// Light that bounced several times gets further into the cloud and forgets its direction: each octave
// carries under half of the energy, sees less depth and points less (Wrenninge et al. 2013).
export fn volumeLightingSun(depth: f32, cosine: f32) -> f32 {
  var sum = 0.0;
  var energy = 1.0;
  var reach = 1.0;
  var g = 1.0;
  for (var i = 0; i < 4; i++) {
    let phase = mix(volumeLightingPhase(cosine, 0.62 * g), volumeLightingPhase(cosine, -0.25 * g), 0.35);
    sum += energy * phase * exp(-depth * reach);
    energy *= 0.45;
    reach *= 0.4;
    g *= 0.5;
  }
  return sum;
}
