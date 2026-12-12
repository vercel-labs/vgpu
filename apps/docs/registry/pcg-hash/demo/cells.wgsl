// The view of `pcg-hash` (page and card): the hash's raw output, one look per cell. The picture is
// split into square cells, and each cell splits again into four while a hash of its position says so
// (up to five times), so the hash draws both the layout and the colours. A cell is filled with:
//   - most of the time, the three channels of pcgHash3d(cell, level, seed) as linear RGB, or
//   - one cell in six, per-pixel white noise: pcgHash2d(pixel) as grey, re-rolled every frame step,
// separated by a thin dark gap. `seed` changes every second, so cells re-roll over time.
import { pcgHash, pcgHash2d, pcgHash3d, pcgHashToUnit } from "../pcg-hash.wgsl";

struct View { size: vec2f, seed: u32, step: u32 }

@group(0) @binding(0) var<uniform> view: View;

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let base = max(view.size.y / 3.0, 1.0);
  let pixel = vec2u(frag.xy);
  var cell = floor(frag.xy / base);
  var size = base;
  var level = 0u;
  // Split while the hash of (cell, level) says so; never below 1/32 of the base.
  loop {
    if (level >= 5u) { break; }
    let h = pcgHash3d(vec3u(vec2u(cell + 4096.0), level ^ (view.seed * 16u)));
    if (pcgHashToUnit(h.x) > 0.62) { break; }
    size = size * 0.5;
    cell = floor(frag.xy / size);
    level += 1u;
  }
  let id = pcgHash3d(vec3u(vec2u(cell + 4096.0), level + 64u + view.seed * 16u));
  var colour = vec3f(pcgHashToUnit(id.x), pcgHashToUnit(id.y), pcgHashToUnit(id.z));
  colour = colour * colour; // about the sRGB decoding: the channels are seen as display values
  if (pcgHash(id.x ^ id.y) % 6u == 0u) {
    let g = pcgHashToUnit(pcgHash2d(pixel + vec2u(0u, view.step * 4099u)).x);
    colour = vec3f(g * g);
  }
  // A gap of about 1.5 pixels between cells.
  let inside = frag.xy - cell * size;
  let gap = min(min(inside.x, inside.y), min(size - inside.x, size - inside.y));
  colour = colour * smoothstep(0.75, 2.0, gap);
  return vec4f(colour, 1.0);
}
