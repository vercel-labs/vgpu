// Gas that burns, rises and leaves smoke, on a staggered 3D grid. Pure module: structs and functions.
//
// Two textures hold the state, both rgba16float:
//   gas       one texel per cell: x temperature above the surroundings (K), y smoke, z fuel, w flame.
//   velocity  (n + 1)^3 texels, metres per second. Texel (i, j, k) holds the speed through the three
//             LOWER faces of cell (i, j, k), so x is known at (i, j + 1/2, k + 1/2) in cells, and so on.
// Positions are metres in the caller's world; `origin` is the lowest corner of the box, y is up.

// The furthest gas may travel in one step, in cells.
export const FIRE_SMOKE_REACH = 6.0;

export struct FireSmokeGrid {
  origin: vec3f, cell: f32,
  size: vec3f, dt: f32,
}

export struct FireSmokeGas {
  gravity: f32, ambient: f32, smokeWeight: f32, swirl: f32,
  wind: vec3f, windRate: f32,
  burnRate: f32, heat: f32, cooling: f32, flameLife: f32,
  smokeYield: f32, smokeLife: f32, expansion: f32, mixing: f32,
}

export struct FireSmokeEmitter {
  center: vec3f, softness: f32,
  radius: vec3f, unrest: f32,
  velocity: vec3f, push: f32,
  fuel: f32, smoke: f32, temperature: f32, scale: f32,
}

// World metres to the 0..1 coordinates of the gas texture.
export fn fireSmokeUv(grid: FireSmokeGrid, world: vec3f) -> vec3f {
  return (world - grid.origin) / (grid.cell * grid.size);
}

// The gas at a point, blended over four cells each way (a cubic B-spline in eight linear reads). Light climbs
// steeply with temperature, which turns the corners of a plain linear read into steps: use this for flames.
export fn fireSmokeSmooth(gas: texture_3d<f32>, samp: sampler, grid: FireSmokeGrid, world: vec3f) -> vec4f {
  let p = fireSmokeUv(grid, world) * grid.size - 0.5;
  let base = floor(p);
  let f = p - base;
  let g = 1.0 - f;
  let w0 = g * g * g / 6.0;
  let w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f);
  let w3 = f * f * f / 6.0;
  let near = w0 + w1;
  let far = 1.0 - near;
  // Each pair of neighbours is one read, placed between them by their weights.
  let a = (base - 0.5 + w1 / near) / grid.size;
  let b = (base + 1.5 + w3 / far) / grid.size;
  var sum = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let side = vec3<bool>((k & 1u) != 0u, (k & 2u) != 0u, (k & 4u) != 0u);
    let w = select(near, far, side);
    sum += w.x * w.y * w.z * textureSampleLevel(gas, samp, select(a, b, side), 0.0);
  }
  return sum;
}

// World metres to the coordinates of the x, y and z speeds in the velocity texture.
// Each is half a cell off along its own axis.
export fn fireSmokeVelocityUv(grid: FireSmokeGrid, world: vec3f, axis: u32) -> vec3f {
  var p = (world - grid.origin) / grid.cell;
  p[axis] += 0.5;
  return p / (grid.size + 1.0);
}

// Radiative cooling, dT/dt = -rate (T / 1000)^4 * 1000, solved exactly over dt: hot gas loses heat fast,
// warm smoke keeps rising. Above 1000 K the first second costs most of the excess.
export fn fireSmokeCool(temperature: f32, rate: f32, dt: f32) -> f32 {
  let t = max(temperature, 0.0) * 0.001;
  return 1000.0 * t / pow(1.0 + 3.0 * rate * dt * t * t * t, 1.0 / 3.0);
}

// Upward pull per unit mass, m/s^2. Bounded by gravity however hot the gas: g (1 - ambient / T).
export fn fireSmokeLift(gas: FireSmokeGas, temperature: f32, smoke: f32) -> f32 {
  let t = max(temperature, 0.0);
  return gas.gravity * (t / (t + gas.ambient) - gas.smokeWeight * smoke);
}

// Share of the fuel that burns in dt. Fuel burns where it meets air, so a solid core stays dark.
export fn fireSmokeBurn(gas: FireSmokeGas, fuel: f32, dt: f32) -> f32 {
  let air = clamp(1.0 - fuel * gas.mixing, 0.0, 1.0);
  return fuel * (1.0 - exp(-gas.burnRate * air * dt));
}

// 1 inside an emitter's ellipsoid, 0 outside, over `softness` of its radius.
export fn fireSmokeEmitterMask(emitter: FireSmokeEmitter, world: vec3f) -> f32 {
  let d = length((world - emitter.center) / max(emitter.radius, vec3f(1e-6)));
  return 1.0 - smoothstep(1.0 - emitter.softness, 1.0 + 1e-5, d);
}
