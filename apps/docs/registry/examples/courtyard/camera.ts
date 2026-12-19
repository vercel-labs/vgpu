export type Triple = [number, number, number];
export interface View {
  yaw: number;
  pitch: number;
  distance: number;
  hour: number;
  moments: boolean;
  ao: 'Off' | 'On' | 'Only';
}
export const initial: View = { yaw: -0.105, pitch: 0.164, distance: 7.12, hour: 14.05, moments: false, ao: 'On' };
const cross = ([a, b, c]: Triple, [x, y, z]: Triple): Triple => [b * z - c * y, c * x - a * z, a * y - b * x];
const unit = (v: Triple) => v.map((x) => x / Math.hypot(...v)) as Triple;
export function cameraFor([width, height]: readonly [number, number], state: View) {
  const { yaw, pitch, distance, hour } = state;
  const forward: Triple = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  // Dolly toward the coffee service rather than the blank wall behind it.
  const close = Math.max(0, (7.12 - distance) / 4.52);
  const eye: Triple = [
    0.03 + 0.3 * close - distance * forward[0],
    1.49 - 0.56 * close - distance * forward[1],
    -0.45 + 1.42 * close - distance * forward[2],
  ];
  const right = unit(cross(forward, [0, 1, 0]));
  const dusk = (hour - 12) / 6;
  const elevation = 1.01 - 0.964 * dusk;
  const azimuth = -0.96 + 1.54 * dusk;
  const sun: Triple = [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  ];
  const lightRight = unit(cross([0, 1, 0], sun));
  return {
    eye,
    forward,
    right,
    up: cross(right, forward),
    width,
    height,
    focal: Math.min(height * 1.16, width * 1.13),
    sun,
    lightRight,
    lightUp: cross(sun, lightRight),
    dusk,
    mode: ['Off', 'On', 'Only'].indexOf(state.ao),
    moments: Number(state.moments),
    pad: 0,
  };
}
