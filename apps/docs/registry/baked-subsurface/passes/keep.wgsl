// Bake, step 2: turn the sums of each row into at most `links` links, then clear the sums.
// Nothing is left out. A row with too many links gets coarser instead: links merge into the patch around them,
// first where that patch looks smallest from the vertex, until the row fits. Only places and sizes decide which
// ones, never the light they carry.
// The extra last column, the light that leaves right beside the vertex, goes to `shares`, before the light of
// the whole row.
// One workgroup per row; each of its 64 threads takes a stretch of the bits that say which columns have anything.
import { BakedSubsurfaceExact, BakedSubsurfaceSettings, bakedSubsurfacePack, bakedSubsurfaceRow } from "../types.wgsl";
// Of each column: the middle and width of what it stands for, and the column of the patch around it.
struct Place { centre: vec3f, width: f32, around: u32 }
// Where the columns of each level start: vertices, five sizes of patch, and the end.
struct Levels { starts: array<vec4u, 2> }
@group(0) @binding(0) var<storage, read_write> sums: array<atomic<u32>>;
@group(0) @binding(1) var<storage, read_write> links: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> shares: array<vec4f>;
@group(0) @binding(3) var<uniform> bake: BakedSubsurfaceSettings;
// What these walks give on a flat surface, against `exact`, what they should have given.
@group(0) @binding(4) var<storage, read> tone: array<u32, 6>;
@group(0) @binding(5) var<uniform> exact: BakedSubsurfaceExact;
@group(0) @binding(6) var<storage, read> places: array<Place>;
@group(0) @binding(7) var<uniform> levels: Levels;

const LANES = 64u;
var<workgroup> found: atomic<u32>;
var<workgroup> crowded: u32;
var<workgroup> parts: array<vec3f, 64>;
var<workgroup> used: atomic<u32>;

// Reads a column and clears it for the next block of rows.
fn take(at: u32) -> vec3f {
  let sum = vec3u(atomicExchange(&sums[at], 0u), atomicExchange(&sums[at + 1u], 0u), atomicExchange(&sums[at + 2u], 0u));
  return vec3f(sum) / 2147483648.0;
}
fn correction() -> vec3f {
  let seen = vec3f(vec3u(tone[0], tone[1], tone[2])) / 1073741824.0;
  return clamp(exact.reflectance / max(seen, vec3f(1e-6)), vec3f(0.5), vec3f(2.0));
}
fn levelStart(level: u32) -> u32 { return levels.starts[level >> 2u][level & 3u]; }
// The words of bits for the columns from `first` to `end` that a thread takes.
fn stretch(first: u32, end: u32, lane: u32) -> vec2u {
  let word = first / 32u;
  let words = (end + 31u) / 32u - word;
  let size = (words + LANES - 1u) / LANES;
  return word + min(vec2u(lane, lane + 1u) * size, vec2u(words));
}

@compute @workgroup_size(64) fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let row = group.x;
  let base = bakedSubsurfaceRow(row, bake.columns);
  let bits = base + 3u * (bake.columns + 1u);
  let mine = stretch(0u, bake.columns, lane);
  let here = places[bake.firstRow + row].centre;
  // A patch takes in what lies inside once its width is below this times its distance, to the power of 1.5: near
  // light matters more, so far patches go first.
  var limit = 0.16;
  for (var round = 0u; round < 40u; round++) {
    var count = 0u;
    for (var i = mine.x; i < mine.y; i++) { count += countOneBits(atomicLoad(&sums[bits + i])); }
    atomicAdd(&found, count);
    workgroupBarrier();
    if (lane == 0u) {
      crowded = u32(atomicLoad(&found) > bake.links);
      atomicStore(&found, 0u);
    }
    if (workgroupUniformLoad(&crowded) == 0u) { break; }
    // From the smallest patches up, so that one round can merge through several sizes.
    for (var level = 0u; level < 5u; level++) {
      let first = levelStart(level);
      let end = levelStart(level + 1u);
      let part = stretch(first, end, lane);
      for (var i = part.x; i < part.y; i++) {
        var left = atomicLoad(&sums[bits + i]);
        while (left != 0u) {
          let bit = firstTrailingBit(left);
          left &= left - 1u;
          let c = 32u * i + bit;
          if (c < first || c >= end) { continue; }
          let around = places[c].around;
          let outer = places[around];
          // In vertex spacings. The one that is added keeps the patches the vertex lies in from holding out forever.
          let away = length(outer.centre - here) / bake.spacing + 1.0;
          if (outer.width >= limit * bake.spacing * away * sqrt(away)) { continue; }
          for (var k = 0u; k < 3u; k++) {
            atomicAdd(&sums[base + 3u * around + k], atomicExchange(&sums[base + 3u * c + k], 0u));
          }
          atomicAnd(&sums[bits + i], ~(1u << bit));
          atomicOr(&sums[bits + around / 32u], 1u << (around % 32u));
        }
      }
      workgroupBarrier();
      storageBarrier();
    }
    // Small steps at first. The far end is only for a handful of links on a large mesh.
    limit *= select(4.0, 1.12, round < 24u);
  }
  let out = (bake.firstRow + row) * bake.links;
  let tint = correction();
  var part = vec3f(0.0);
  for (var i = mine.x; i < mine.y; i++) {
    var left = atomicExchange(&sums[bits + i], 0u);
    while (left != 0u) {
      let c = 32u * i + firstTrailingBit(left);
      left &= left - 1u;
      let w = take(base + 3u * c) * tint;
      part += w;
      let packed = bakedSubsurfacePack(w);
      if (packed != 0u) {
        let next = atomicAdd(&used, 1u);
        if (next < bake.links) { links[out + next] = vec2u(c, packed); }
      }
    }
  }
  parts[lane] = part;
  workgroupBarrier();
  // The gather stops at the first empty link.
  for (var i = atomicLoad(&used) + lane; i < bake.links; i += LANES) { links[out + i] = vec2u(0u); }
  if (lane == 0u) {
    var whole = vec3f(0.0);
    for (var i = 0u; i < LANES; i++) { whole += parts[i]; }
    shares[2u * (bake.firstRow + row)] = vec4f(take(base + 3u * bake.columns) * tint, 0.0);
    shares[2u * (bake.firstRow + row) + 1u] = vec4f(whole, 0.0);
  }
}
