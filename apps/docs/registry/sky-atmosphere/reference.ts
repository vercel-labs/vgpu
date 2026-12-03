/**
 * CPU reference of the `sky-atmosphere` registry item, written from sections 3 and 5 of its contract
 * (S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", EGSR 2020)
 * and not from the WGSL. Everything is float64, in kilometres, planet centre at the origin, y up.
 *
 * It builds the three tables the way the contract describes (a table is an array of rgba texels, stored
 * rounded to a half float because the GPU tables are `rgba16float`), samples them with the bilinear,
 * clamp-to-edge filter of the item's sampler, and answers the four functions an experience calls:
 * `skyLuminance`, `skySunDisc`, `skySunLight` and `skyAmbient`.
 */

export type Vec3 = [number, number, number];

/** The medium, in the units of the paper: per km and km. Defaults of contract section 4. */
export interface ReferenceMedium {
  groundRadius: number;
  atmosphereRadius: number;
  rayleighScattering: Vec3;
  rayleighScaleHeight: number;
  mieScattering: Vec3;
  mieAbsorption: Vec3;
  mieScaleHeight: number;
  mieG: number;
  ozoneAbsorption: Vec3;
  ozoneCenter: number;
  ozoneWidth: number;
  groundAlbedo: Vec3;
}

export const DEFAULT_MEDIUM: ReferenceMedium = {
  groundRadius: 6360,
  atmosphereRadius: 6460,
  rayleighScattering: [0.005802, 0.013558, 0.0331],
  rayleighScaleHeight: 8,
  mieScattering: [0.003996, 0.003996, 0.003996],
  mieAbsorption: [0.0044, 0.0044, 0.0044],
  mieScaleHeight: 1.2,
  mieG: 0.8,
  ozoneAbsorption: [0.00065, 0.001881, 0.000085],
  ozoneCenter: 25,
  ozoneWidth: 15,
  groundAlbedo: [0.3, 0.3, 0.3],
};

export const DEFAULT_SUN_ANGULAR_RADIUS = 0.004651;

export const TRANSMITTANCE_SIZE: [number, number] = [256, 64];
export const MULTI_SCATTER_SIZE: [number, number] = [32, 32];
export const SKY_VIEW_SIZE: [number, number] = [192, 108];

/** A table of rgba texels, row 0 on top, values already rounded to half floats. */
export interface Table {
  width: number;
  height: number;
  data: Float64Array;
}

// --- small vector and scalar helpers ---

const PI = Math.PI;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3): number => Math.sqrt(dot(a, a));
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a));
const saturate = (x: number): number => Math.min(1, Math.max(0, x));
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = saturate((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const exp3 = (a: Vec3): Vec3 => [Math.exp(a[0]), Math.exp(a[1]), Math.exp(a[2])];
const f32 = (a: Vec3): Vec3 => [Math.fround(a[0]), Math.fround(a[1]), Math.fround(a[2])];

/** `x` rounded to the nearest half float (ties to even); the format of the item's tables. */
export function toHalf(x: number): number {
  if (x === 0 || !Number.isFinite(x)) return x;
  const a = Math.abs(x);
  if (a >= 65520) return x > 0 ? Infinity : -Infinity;
  let e = Math.floor(Math.log2(a));
  if (2 ** e > a) e--;
  if (2 ** (e + 1) <= a) e++;
  e = Math.max(-14, e);
  const ulp = 2 ** (e - 10);
  const q = a / ulp;
  const floor = Math.floor(q);
  const rest = q - floor;
  const rounded = rest > 0.5 || (rest === 0.5 && floor % 2 === 1) ? floor + 1 : floor;
  return Math.sign(x) * rounded * ulp;
}

/** Nearest non-negative intersection of the ray with a sphere at the origin; -1 when there is none. */
function nearestHit(origin: Vec3, dir: Vec3, radius: number): number {
  const b = dot(origin, dir);
  const c = dot(origin, origin) - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return -1;
  const root = Math.sqrt(discriminant);
  const near = -b - root;
  if (near >= 0) return near;
  const far = -b + root;
  return far >= 0 ? far : -1;
}

// --- the medium and the phases (contract section 3) ---

export interface MediumSample {
  rayleigh: Vec3;
  mie: Vec3;
  scattering: Vec3;
  extinction: Vec3;
}

/** The medium at height `h` km above the ground. */
export function mediumAt(m: ReferenceMedium, h: number): MediumSample {
  const rayleigh = scale(m.rayleighScattering, Math.exp(-h / m.rayleighScaleHeight));
  const mieDensity = Math.exp(-h / m.mieScaleHeight);
  const mie = scale(m.mieScattering, mieDensity);
  const ozone = scale(m.ozoneAbsorption, Math.max(0, 1 - Math.abs(h - m.ozoneCenter) / m.ozoneWidth));
  const scattering = add(rayleigh, mie);
  const extinction = add(add(scattering, scale(m.mieAbsorption, mieDensity)), ozone);
  return { rayleigh, mie, scattering, extinction };
}

export const rayleighPhase = (c: number): number => (3 / (16 * PI)) * (1 + c * c);

/** Cornette-Shanks; `c = 1` looks straight at the sun. */
export const miePhase = (g: number, c: number): number =>
  ((3 / (8 * PI)) * (1 - g * g) * (1 + c * c)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * c, 1.5));

const sampleHeight = (m: ReferenceMedium, position: Vec3): number => Math.max(0, length(position) - m.groundRadius);

// --- tables ---

/** Bilinear sample at texture coordinates `(u, v)` with clamp-to-edge addressing. */
export function sampleTable(table: Table, u: number, v: number): [number, number, number, number] {
  const x = u * table.width - 0.5;
  const y = v * table.height - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const column = (i: number) => clamp(i, 0, table.width - 1);
  const row = (j: number) => clamp(j, 0, table.height - 1);
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const at = (i: number, j: number) => table.data[(row(j) * table.width + column(i)) * 4 + c]!;
    out[c] =
      at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
  }
  return out;
}

const rgb = (texel: [number, number, number, number]): Vec3 => [texel[0], texel[1], texel[2]];

function topDistance(m: ReferenceMedium, r: number, mu: number): number {
  const top = m.atmosphereRadius;
  return Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + top * top)));
}

/** `T(r, mu)` by 40 midpoint steps: the transmittance from height `r` (km from the centre) to the top. */
export function transmittanceIntegral(m: ReferenceMedium, r: number, mu: number): Vec3 {
  const d = topDistance(m, r, mu);
  const steps = 40;
  const dt = d / steps;
  const origin: Vec3 = [0, r, 0];
  const dir: Vec3 = [Math.sqrt(Math.max(0, 1 - mu * mu)), mu, 0];
  let optical: Vec3 = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * dt;
    const position = add(origin, scale(dir, t));
    optical = add(optical, scale(mediumAt(m, sampleHeight(m, position)).extinction, dt));
  }
  return exp3(scale(optical, -1));
}

/** The `(u, v)` of the transmittance table for `(r, mu)`, used as texture coordinates as they are. */
export function transmittanceUv(m: ReferenceMedium, r: number, mu: number): [number, number] {
  const horizon = Math.sqrt(m.atmosphereRadius ** 2 - m.groundRadius ** 2);
  const rho = Math.sqrt(Math.max(0, (r - m.groundRadius) * (r + m.groundRadius)));
  const d = topDistance(m, r, mu);
  const dMin = m.atmosphereRadius - r;
  const dMax = rho + horizon;
  return [(d - dMin) / (dMax - dMin), rho / horizon];
}

/** The `(r, mu)` of texel `(i, j)` of the transmittance table. */
export function transmittanceTexel(m: ReferenceMedium, i: number, j: number): { r: number; mu: number } {
  const [width, height] = TRANSMITTANCE_SIZE;
  const horizon = Math.sqrt(m.atmosphereRadius ** 2 - m.groundRadius ** 2);
  const u = (i + 0.5) / width;
  const v = (j + 0.5) / height;
  const rho = horizon * v;
  const r = Math.sqrt(rho * rho + m.groundRadius ** 2);
  const dMin = m.atmosphereRadius - r;
  const dMax = rho + horizon;
  const d = dMin + u * (dMax - dMin);
  const mu = d === 0 ? 1 : clamp((horizon * horizon - rho * rho - d * d) / (2 * r * d), -1, 1);
  return { r, mu };
}

export function buildTransmittanceTable(m: ReferenceMedium): Table {
  const [width, height] = TRANSMITTANCE_SIZE;
  const data = new Float64Array(width * height * 4);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const { r, mu } = transmittanceTexel(m, i, j);
      const t = transmittanceIntegral(m, r, mu);
      const base = (j * width + i) * 4;
      data[base] = toHalf(t[0]);
      data[base + 1] = toHalf(t[1]);
      data[base + 2] = toHalf(t[2]);
      data[base + 3] = 1;
    }
  }
  return { width, height, data };
}

/** `T(r, mu)` read from the transmittance table. */
export function lookupTransmittance(m: ReferenceMedium, transmittance: Table, r: number, mu: number): Vec3 {
  const [u, v] = transmittanceUv(m, r, mu);
  return rgb(sampleTable(transmittance, u, v));
}

/** `sub(x, n)`: the mapping of the published lookups into the half-texel-inset part of a table. */
const sub = (x: number, n: number): number => ((x + 0.5 / n) * n) / (n + 1);
const fromSubUvsToUnit = (u: number, n: number): number => ((u - 0.5 / n) * n) / (n - 1);

interface Integration {
  /** Luminance. */
  L: Vec3;
  throughput: Vec3;
  /** The fraction scattered, for the series of scattering orders. */
  F: Vec3;
}

interface IntegrationOptions {
  m: ReferenceMedium;
  transmittance: Table;
  /** The multi-scatter table; required when `multi`. */
  multiScatter?: Table;
  origin: Vec3;
  dir: Vec3;
  sunDir: Vec3;
  steps: number;
  phases: boolean;
  ground: boolean;
  multi: boolean;
  sunIlluminance: Vec3;
}

/** `Psi(r, muS)` read from the multi-scatter table with the published mapping. */
function lookupMultiScatter(m: ReferenceMedium, multiScatter: Table, r: number, muS: number): Vec3 {
  const u = sub(saturate(0.5 + 0.5 * muS), 32);
  const v = sub(saturate((r - m.groundRadius) / (m.atmosphereRadius - m.groundRadius)), 32);
  return rgb(sampleTable(multiScatter, u, v));
}

/** The integrator `I` of contract section 3. */
function integrate(options: IntegrationOptions): Integration {
  const { m, transmittance, multiScatter, origin, dir, sunDir, steps, phases, ground, multi, sunIlluminance } = options;
  const tGround = nearestHit(origin, dir, m.groundRadius);
  const tTop = nearestHit(origin, dir, m.atmosphereRadius);
  if (tGround < 0 && tTop < 0) return { L: [0, 0, 0], throughput: [1, 1, 1], F: [0, 0, 0] };
  const endsOnGround = tGround >= 0 && (tTop < 0 || tGround <= tTop);
  const tMax = tGround < 0 ? tTop : tTop < 0 ? tGround : Math.min(tGround, tTop);
  const dt = tMax / steps;
  const cosine = dot(dir, sunDir);
  const phaseRayleigh = rayleighPhase(cosine);
  const phaseMie = miePhase(m.mieG, cosine);

  let L: Vec3 = [0, 0, 0];
  let F: Vec3 = [0, 0, 0];
  let throughput: Vec3 = [1, 1, 1];
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.3) * dt;
    const x = add(origin, scale(dir, t));
    const r = length(x);
    const medium = mediumAt(m, Math.max(0, r - m.groundRadius));
    const up = scale(x, 1 / r);
    const muS = dot(sunDir, up);
    const shadow = nearestHit(add(x, scale(up, 0.01)), sunDir, m.groundRadius) >= 0 ? 0 : 1;
    const phaseTerm: Vec3 = phases
      ? add(scale(medium.mie, phaseMie), scale(medium.rayleigh, phaseRayleigh))
      : scale(medium.scattering, 1 / (4 * PI));
    let S = scale(mul(lookupTransmittance(m, transmittance, r, muS), phaseTerm), shadow);
    if (multi) S = add(S, mul(lookupMultiScatter(m, multiScatter!, r, muS), medium.scattering));
    S = mul(sunIlluminance, S);

    const extinction: Vec3 = [Math.max(medium.extinction[0], 1e-7), Math.max(medium.extinction[1], 1e-7), Math.max(medium.extinction[2], 1e-7)];
    for (let c = 0; c < 3; c++) {
      const stepT = Math.exp(-extinction[c]! * dt);
      L[c] = L[c]! + (throughput[c]! * (S[c]! - S[c]! * stepT)) / extinction[c]!;
      F[c] = F[c]! + (throughput[c]! * (medium.scattering[c]! - medium.scattering[c]! * stepT)) / extinction[c]!;
      throughput[c] = throughput[c]! * stepT;
    }
  }
  if (ground && endsOnGround) {
    const hit = add(origin, scale(dir, tGround));
    const muSGround = dot(sunDir, scale(hit, 1 / length(hit)));
    const bounce = scale(
      mul(mul(sunIlluminance, lookupTransmittance(m, transmittance, m.groundRadius, muSGround)), mul(throughput, m.groundAlbedo)),
      Math.max(muSGround, 0) / PI,
    );
    L = add(L, bounce);
  }
  return { L, throughput, F };
}

/** The multi-scatter table `Psi(r, muS)` of the medium. It does not depend on the sun's illuminance. */
export function buildMultiScatterTable(m: ReferenceMedium, transmittance: Table): Table {
  const [width, height] = MULTI_SCATTER_SIZE;
  const data = new Float64Array(width * height * 4);
  const directions: Vec3[] = [];
  for (let a = 0; a < 8; a++) {
    for (let b = 0; b < 8; b++) {
      const theta = (2 * PI * (a + 0.5)) / 8;
      const phi = Math.acos(1 - (2 * (b + 0.5)) / 8);
      directions.push([Math.cos(theta) * Math.sin(phi), Math.cos(phi), Math.sin(theta) * Math.sin(phi)]);
    }
  }
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const uvX = fromSubUvsToUnit((i + 0.5) / width, width);
      const uvY = fromSubUvsToUnit((j + 0.5) / height, height);
      const muS = 2 * uvX - 1;
      const r = m.groundRadius + saturate(uvY + 0.01) * (m.atmosphereRadius - m.groundRadius);
      const sunDir: Vec3 = [0, muS, -Math.sqrt(Math.max(0, 1 - muS * muS))];
      let lSum: Vec3 = [0, 0, 0];
      let fSum: Vec3 = [0, 0, 0];
      for (const dir of directions) {
        const result = integrate({
          m,
          transmittance,
          origin: [0, r, 0],
          dir,
          sunDir,
          steps: 20,
          phases: false,
          ground: true,
          multi: false,
          sunIlluminance: [1, 1, 1],
        });
        lSum = add(lSum, result.L);
        fSum = add(fSum, result.F);
      }
      const base = (j * width + i) * 4;
      for (let c = 0; c < 3; c++) {
        const mean = lSum[c]! / directions.length;
        const fraction = fSum[c]! / directions.length;
        data[base + c] = toHalf(mean / Math.max(1e-4, 1 - fraction));
      }
      data[base + 3] = 1;
    }
  }
  return { width, height, data };
}

/** `beta`: the angle from straight down to the horizon, seen from `r0`. */
const horizonAngle = (m: ReferenceMedium, r0: number): number =>
  Math.acos(Math.sqrt(Math.max(0, (r0 - m.groundRadius) * (r0 + m.groundRadius))) / r0);

/** The sky-view table for the observer height `r0` and the sun's zenith cosine `muS`. */
export function buildSkyViewTable(
  m: ReferenceMedium,
  transmittance: Table,
  multiScatter: Table,
  r0: number,
  muS: number,
  sunIlluminance: Vec3,
): Table {
  const [width, height] = SKY_VIEW_SIZE;
  const data = new Float64Array(width * height * 4);
  const beta = horizonAngle(m, r0);
  const zenithHorizon = PI - beta;
  const sunDir: Vec3 = [Math.sqrt(Math.max(0, 1 - muS * muS)), muS, 0];
  for (let j = 0; j < height; j++) {
    const y = fromSubUvsToUnit((j + 0.5) / height, height);
    let viewZenithCos: number;
    if (y < 0.5) {
      const c = 1 - (1 - 2 * y) ** 2;
      viewZenithCos = Math.cos(zenithHorizon * c);
    } else {
      const c = (2 * y - 1) ** 2;
      viewZenithCos = Math.cos(zenithHorizon + beta * c);
    }
    const s = Math.sqrt(Math.max(0, 1 - viewZenithCos * viewZenithCos));
    for (let i = 0; i < width; i++) {
      const x = fromSubUvsToUnit((i + 0.5) / width, width);
      const lightViewCos = 1 - 2 * x * x;
      const dir: Vec3 = [s * lightViewCos, viewZenithCos, s * Math.sqrt(Math.max(0, 1 - lightViewCos * lightViewCos))];
      const result = integrate({
        m,
        transmittance,
        multiScatter,
        origin: [0, r0, 0],
        dir,
        sunDir,
        steps: 30,
        phases: true,
        ground: false,
        multi: true,
        sunIlluminance,
      });
      const base = (j * width + i) * 4;
      data[base] = toHalf(result.L[0]);
      data[base + 1] = toHalf(result.L[1]);
      data[base + 2] = toHalf(result.L[2]);
      data[base + 3] = toHalf((result.throughput[0] + result.throughput[1] + result.throughput[2]) / 3);
    }
  }
  return { width, height, data };
}

// --- a complete reference sky ---

export interface ReferenceOptions {
  /** Not necessarily normalised. */
  sunDirection: Vec3;
  /** Metres; below 1 is raised to 1. Default 2. */
  altitude?: number;
  sunIlluminance?: Vec3;
  sunAngularRadius?: number;
  medium?: Partial<ReferenceMedium>;
}

export interface ReferenceSky {
  medium: ReferenceMedium;
  /** The uniform's `observerHeight`: km from the centre, as an f32. */
  observerHeight: number;
  /** The uniform's `sunDirection`: normalised, as f32. */
  sunDirection: Vec3;
  sunIlluminance: Vec3;
  sunAngularRadius: number;
  transmittance: Table;
  multiScatter: Table;
  skyView: Table;
}

const mediumTables = new Map<string, { transmittance: Table; multiScatter: Table }>();

/** The two tables that depend on the medium only, cached per medium. */
export function mediumTablesOf(m: ReferenceMedium): { transmittance: Table; multiScatter: Table } {
  const key = JSON.stringify(m);
  let tables = mediumTables.get(key);
  if (!tables) {
    const transmittance = buildTransmittanceTable(m);
    tables = { transmittance, multiScatter: buildMultiScatterTable(m, transmittance) };
    mediumTables.set(key, tables);
  }
  return tables;
}

/** Builds the three tables and the uniform values for the options, the way the item must. */
export function referenceSky(options: ReferenceOptions): ReferenceSky {
  const medium: ReferenceMedium = { ...DEFAULT_MEDIUM, ...options.medium };
  const altitude = Math.max(1, options.altitude ?? 2);
  const observerHeight = Math.fround(medium.groundRadius + altitude / 1000);
  const sunDirection = f32(normalize(options.sunDirection));
  const sunIlluminance = f32(options.sunIlluminance ?? [1, 1, 1]);
  const { transmittance, multiScatter } = mediumTablesOf(medium);
  const skyView = buildSkyViewTable(medium, transmittance, multiScatter, observerHeight, sunDirection[1], sunIlluminance);
  return {
    medium,
    observerHeight,
    sunDirection,
    sunIlluminance,
    sunAngularRadius: Math.fround(options.sunAngularRadius ?? DEFAULT_SUN_ANGULAR_RADIUS),
    transmittance,
    multiScatter,
    skyView,
  };
}

// --- the four functions an experience calls (contract section 5) ---

/** The `(u, v)` of the sky-view table for a unit direction. */
export function skyViewUv(sky: ReferenceSky, direction: Vec3): [number, number] {
  const m = sky.medium;
  const r0 = sky.observerHeight;
  const viewZenithCos = direction[1];
  const sunHorizontal = sky.sunDirection[0] ** 2 + sky.sunDirection[2] ** 2;
  const directionHorizontal = direction[0] ** 2 + direction[2] ** 2;
  const lightViewCos =
    sunHorizontal < 1e-12 || directionHorizontal < 1e-12
      ? 1
      : (direction[0] * sky.sunDirection[0] + direction[2] * sky.sunDirection[2]) / Math.sqrt(sunHorizontal * directionHorizontal);
  const beta = horizonAngle(m, r0);
  const zenithHorizon = PI - beta;
  const zenith = Math.acos(clamp(viewZenithCos, -1, 1));
  const hitsGround = nearestHit([0, r0, 0], direction, m.groundRadius) >= 0;
  const v = hitsGround
    ? 0.5 + 0.5 * Math.sqrt(saturate((zenith - zenithHorizon) / beta))
    : 0.5 * (1 - Math.sqrt(saturate(1 - zenith / zenithHorizon)));
  const u = Math.sqrt(saturate(0.5 - 0.5 * lightViewCos));
  return [sub(u, SKY_VIEW_SIZE[0]), sub(v, SKY_VIEW_SIZE[1])];
}

/** Radiance of the sky from the unit `direction`, without the sun disc. */
export function skyLuminance(sky: ReferenceSky, direction: Vec3): Vec3 {
  const [u, v] = skyViewUv(sky, direction);
  return rgb(sampleTable(sky.skyView, u, v));
}

/** `T(r, mu)` from the reference's own transmittance table. */
export function skyTransmittance(sky: ReferenceSky, r: number, mu: number): Vec3 {
  return lookupTransmittance(sky.medium, sky.transmittance, r, mu);
}

/** Radiance of the sun disc seen in `direction`; 0 outside it and when the direction hits the ground. */
export function skySunDisc(sky: ReferenceSky, direction: Vec3): Vec3 {
  const a = sky.sunAngularRadius;
  if (nearestHit([0, sky.observerHeight, 0], direction, sky.medium.groundRadius) >= 0) return [0, 0, 0];
  const edge = smoothstep(Math.cos(a), Math.cos(0.9 * a), dot(direction, sky.sunDirection));
  if (edge === 0) return [0, 0, 0];
  const solidAngle = 2 * PI * (1 - Math.cos(a));
  const transmittance = skyTransmittance(sky, sky.observerHeight, direction[1]);
  return scale(mul(sky.sunIlluminance, transmittance), edge / solidAngle);
}

/** The cosine of the horizon's zenith angle, from the observer. */
export function horizonCosine(sky: ReferenceSky): number {
  const r0 = sky.observerHeight;
  const m = sky.medium;
  return -Math.sqrt(Math.max(0, (r0 - m.groundRadius) * (r0 + m.groundRadius))) / r0;
}

/** The light a surface at the observer receives per unit area facing the sun. */
export function skySunLight(sky: ReferenceSky): Vec3 {
  const muH = horizonCosine(sky);
  const a = sky.sunAngularRadius;
  const y = sky.sunDirection[1];
  const visible = smoothstep(muH - a, muH + a, y);
  const transmittance = skyTransmittance(sky, sky.observerHeight, Math.max(y, muH));
  return scale(mul(sky.sunIlluminance, transmittance), visible);
}

/**
 * `skyAtmosphereHorizonBlend` from its formula: `surface` mixed into the sky seen along
 * normalize(direction.x, 0.003, direction.z) by 1 - 2^(-distance / halfDistance). `surface` itself when
 * `distance <= 0` or `halfDistance <= 0`; a direction with no horizontal part takes the sun's azimuth
 * (+x when the sun has none either).
 */
export function skyHorizonBlend(sky: ReferenceSky, surface: Vec3, direction: Vec3, distance: number, halfDistance: number): Vec3 {
  if (!(distance > 0) || !(halfDistance > 0)) return surface;
  let [x, , z] = direction;
  if (x * x + z * z < 1e-12) {
    const [sx, , sz] = sky.sunDirection;
    const sunLength = Math.hypot(sx, sz);
    [x, z] = sunLength * sunLength < 1e-12 ? [1, 0] : [sx / sunLength, sz / sunLength];
  }
  const horizon = skyLuminance(sky, f32(normalize([x, 0.003, z])));
  const replaced = 1 - 2 ** (-distance / halfDistance);
  return add(scale(surface, 1 - replaced), scale(horizon, replaced));
}

/** The five directions of `skyAtmosphereAmbient`: the zenith and four at 30 degrees above the horizon. */
export function ambientDirections(sky: ReferenceSky): Vec3[] {
  const [sx, , sz] = sky.sunDirection;
  const azimuth = sx * sx + sz * sz < 1e-12 ? 0 : Math.atan2(sz, sx);
  const directions: Vec3[] = [[0, 1, 0]];
  for (let k = 0; k < 4; k++) {
    const phi = azimuth + (k * PI) / 2;
    directions.push([Math.cos(PI / 6) * Math.cos(phi), 0.5, Math.cos(PI / 6) * Math.sin(phi)]);
  }
  return directions;
}

/** The mean of `skyLuminance` over the five ambient directions. */
export function skyAmbient(sky: ReferenceSky): Vec3 {
  let sum: Vec3 = [0, 0, 0];
  for (const direction of ambientDirections(sky)) sum = add(sum, skyLuminance(sky, f32(direction)));
  return scale(sum, 0.2);
}
