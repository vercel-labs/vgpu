// Small, DOM-free motion helpers: a damped spring for presses, values and
// switches, the lamp's colour for a temperature, and the lamp's height.

export interface Spring {
  value: number;
  velocity: number;
}

export interface SpringConfig {
  readonly stiffness: number;
  readonly damping: number;
}

/** Keys sink fast and bounce back with a little overshoot. */
export const PRESS: SpringConfig = { stiffness: 1100, damping: 26 };
/** Switch knobs travel with a short settle. */
export const TRAVEL: SpringConfig = { stiffness: 420, damping: 30 };
/** Values follow input closely; presets glide. */
export const VALUE: SpringConfig = { stiffness: 900, damping: 60 };
export const HOVER: SpringConfig = { stiffness: 300, damping: 34 };

/** Critically damped: no overshoot, for prefers-reduced-motion. */
export function calm({ stiffness }: SpringConfig): SpringConfig {
  return { stiffness, damping: 2 * Math.sqrt(stiffness) };
}

const SUBSTEP = 1 / 240;

/** Advances a unit-mass spring toward `target` with fixed substeps; stable for any frame time. */
export function stepSpring(spring: Spring, target: number, dt: number, { stiffness, damping }: SpringConfig): number {
  let remaining = Math.min(Math.max(dt, 0), 0.1);
  while (remaining > 1e-6) {
    const h = Math.min(SUBSTEP, remaining);
    const acceleration = stiffness * (target - spring.value) - damping * spring.velocity;
    spring.velocity += acceleration * h;
    spring.value += spring.velocity * h;
    remaining -= h;
  }
  if (Math.abs(target - spring.value) < 1e-4 && Math.abs(spring.velocity) < 1e-3) {
    spring.value = target;
    spring.velocity = 0;
  }
  return spring.value;
}

/** Frame-rate independent exponential approach with time constant `tau` seconds. */
export function approach(current: number, target: number, dt: number, tau: number): number {
  if (tau <= 0) return target;
  return target + (current - target) * Math.exp(-Math.max(dt, 0) / tau);
}

function srgbChannelToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/**
 * Linear RGB of a black body at `kelvin`, normalised so its brightest channel
 * is 1 (Tanner Helland's fit of the CIE data, good from 1000 K to 40000 K).
 */
export function blackBody(kelvin: number): [number, number, number] {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  const red = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const rgb = [red, green, blue].map((channel) => srgbChannelToLinear(Math.min(255, Math.max(0, channel)) / 255));
  const peak = Math.max(...rgb, 1e-6);
  return [rgb[0]! / peak, rgb[1]! / peak, rgb[2]! / peak];
}

/** Lamp height above the tabletop in CSS px for the 0..1 Height slider. */
export function lampHeight(height: number): number {
  return 110 + 640 * height * height;
}

/** Irradiance a lamp `z` px high gives a flat surface a typical 360 px away (shade.wgsl's falloff). */
function flatIrradiance(z: number): number {
  const distance = Math.hypot(z, 360);
  return z / distance / (1 + (distance * distance) / (1100 * 1100));
}

const REFERENCE_IRRADIANCE = flatIrradiance(lampHeight(0.55));

/**
 * Exposure that partly compensates the lamp's height: a lamp overhead floods
 * flat surfaces, a low one grazes them. Height still changes the mood, but
 * neither end burns out or sinks into the ambient.
 */
export function lampExposure(z: number): number {
  return Math.min(1.5, Math.max(0.7, (REFERENCE_IRRADIANCE / flatIrradiance(z)) ** 0.55));
}

/** Lamp radiance multiplier for the 0..1 Intensity slider. */
export function lampPower(intensity: number): number {
  return 0.25 + 2.1 * intensity;
}

/** Surface extrusion multiplier for the 0..1 Depth slider. */
export function depthScale(depth: number): number {
  return 0.2 + 1.6 * depth;
}
