// How the campfire's gas looks: soot glows by its temperature, smoke scatters and blocks light.
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";
import { GLOW_REFERENCE } from "./campfire.wgsl";
export const SMOKE_EXTINCTION = 4.2;
export const SOOT_EXTINCTION = 26.0;
// The camera would need two exposures: one for the flames, one for what they light. The flames are drawn
// dimmer than the light they cast, by this much.
export const FLAME_GLOW = 190.0;
export const LAMP_GAIN = 2.2;
export const SMOKE_ALBEDO = vec3f(0.62, 0.62, 0.64);

// gas: temperature above the air (K), smoke, fuel, flame. Radiance per metre.
export fn flameGlow(gas: vec4f) -> vec3f {
  let soot = gas.w;
  if (soot < 1e-4) { return vec3f(0.0); }
  return blackbodyColor(gas.x + 283.0, GLOW_REFERENCE) * soot * FLAME_GLOW;
}
export fn gasExtinction(gas: vec4f) -> f32 { return SMOKE_EXTINCTION * gas.y + SOOT_EXTINCTION * gas.w; }
