// The picture of `blelloch-scan`'s page and card, in linear sRGB (the present pass encodes it). Left:
// the grid, live cells in their colour. Right: the same cells after compaction, packed in reading order
// at the slots the scan gave them (`compacted[j]` is the cell that went to slot j; `total` of them).
import { GRID_H, GRID_W, gridCellColor } from "./grid.wgsl";

struct Panels { size: vec2f, _pad0: f32, _pad1: f32 }

@group(0) @binding(0) var<uniform> panels: Panels;
@group(0) @binding(1) var<storage, read> flags: array<u32>;
@group(0) @binding(2) var<storage, read> compacted: array<u32>;
@group(0) @binding(3) var<storage, read> total: array<u32>;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let background = vec3f(0.008, 0.009, 0.012);
  let gap = 0.03 * panels.size.y;
  let width = min((panels.size.x - 3.0 * gap) * 0.5, (panels.size.y - 2.0 * gap) * f32(GRID_W) / f32(GRID_H));
  let height = width * f32(GRID_H) / f32(GRID_W);
  let left = 0.5 * (panels.size.x - 2.0 * width - gap);
  let top = 0.5 * (panels.size.y - height);
  var x = frag.x - left;
  var right = false;
  if (x > width + gap) {
    x -= width + gap;
    right = true;
  }
  let y = frag.y - top;
  if (x < 0.0 || x >= width || y < 0.0 || y >= height) {
    return vec4f(background, 1.0);
  }
  let cellSize = width / f32(GRID_W);
  let cell = vec2u(u32(x / cellSize), u32(y / cellSize));
  let inside = fract(vec2f(x, y) / cellSize);
  let tile = all(inside > vec2f(0.12)) && all(inside < vec2f(0.88));
  let index = cell.y * GRID_W + cell.x;
  let empty = vec3f(0.022, 0.024, 0.03);
  var color = empty;
  if (!right) {
    if (flags[index] == 1u) {
      color = gridCellColor(cell);
    }
  } else if (index < total[0]) {
    let source = compacted[index];
    color = gridCellColor(vec2u(source % GRID_W, source / GRID_W));
  }
  return vec4f(select(mix(background, empty, 0.6), color, tile), 1.0);
}
