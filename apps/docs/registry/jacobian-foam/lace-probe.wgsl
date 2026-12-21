// Entry shader of the property tests of `jacobianFoamLace` (gpu.test.ts). Renders a grid of probes into an
// rgba32float target; the result is in `r`. Probe (i, j) is at the pixel (i, j) and `probe.mode` picks:
//   0: density = probe.density, p = origin + i * stepX + j * stepY, footprint = probe.footprint
//   1: density = i / 255 (a ramp of 256 densities along a row), p = origin + j * stepY, footprint = probe.footprint
//   2: the eight pinned cases: probe i uses PIN_DENSITY[i], PIN_FOOTPRINT[i] and p = origin + i * stepX
import { JacobianFoamLace, jacobianFoamLace } from "./jacobian-foam.wgsl";

struct Probe {
  lace: JacobianFoamLace,
  origin: vec2f,
  stepX: vec2f,
  stepY: vec2f,
  density: f32,
  footprint: f32,
  mode: u32,
  _pad: u32,
}

@group(0) @binding(0) var<uniform> probe: Probe;

// Near, in the transition to the coarse lace (0.4 to 1 m), coarse (4 m), and far (cells are 0.8 m in the pinned test).
const PIN_DENSITY = array<f32, 8>(0.70, 0.45, 0.60, 0.95, 1.00, 1.00, 0.65, 0.85);
const PIN_FOOTPRINT = array<f32, 8>(0.01, 0.05, 0.20, 0.40, 0.70, 1.00, 4.00, 80.0);

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let cell = floor(frag.xy);
  var density = probe.density;
  var footprint = probe.footprint;
  var p = probe.origin + cell.x * probe.stepX + cell.y * probe.stepY;
  if (probe.mode == 1u) {
    density = cell.x / 255.0;
    p = probe.origin + cell.y * probe.stepY;
  }
  if (probe.mode == 2u) {
    let k = u32(cell.x);
    density = PIN_DENSITY[k];
    footprint = PIN_FOOTPRINT[k];
    p = probe.origin + cell.x * probe.stepX;
  }
  return vec4f(jacobianFoamLace(probe.lace, density, p, footprint), 0.0, 0.0, 1.0);
}
