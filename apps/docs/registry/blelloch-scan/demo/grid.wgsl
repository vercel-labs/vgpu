// Shared by the demo passes of `blelloch-scan`: the cell grid and the colour of a cell. Demo only.
import { linearSrgbFromOklab, oklabFromOklch } from "../../oklab-color/oklab-color.wgsl";

export const GRID_W: u32 = 96u;
export const GRID_H: u32 = 96u;

// Colour of the cell at `cell` (column, row): hue by its angle around the centre, lighter towards it.
export fn gridCellColor(cell: vec2u) -> vec3f {
  let p = (vec2f(cell) + 0.5) / vec2f(f32(GRID_W), f32(GRID_H)) - 0.5;
  let q = p;
  let hue = atan2(q.y, q.x);
  let l = mix(0.88, 0.6, saturate(length(q) * 1.8));
  return saturate(linearSrgbFromOklab(oklabFromOklch(vec3f(l, 0.13, hue))));
}
