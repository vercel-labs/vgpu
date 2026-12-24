// A box tree for things that all move, every frame. Its shape is fixed: every node has four
// children, every level is full, and a node finds its children by arithmetic, so there are no
// pointers to rebuild. A frame only refits the boxes, from the leaves up, to wherever the items are.
//
//   N nodes in all, `top` of them on the first level (1 or 2). Every other node is one of four
//   children, so N = 4 inner + top. As N % 4 is then `top`, the node count alone gives the shape:
//     inner = (N - top) / 4      nodes from `inner` on are leaves
//     children of node k = 4 k + top ... 4 k + top + 3
//     items under leaf k = slots 4 (k - inner) ... 4 (k - inner) + 3
//
// Which item sits in which slot is the caller's choice (`arrangeRefitBvh` makes a good one). Any
// choice gives right answers; a good one gives small boxes, so rays visit fewer nodes.
//
// The walk is caller-driven: read the node it asks for, and test the items of each leaf yourself.
// Boxes are met with the slab method, entry = max(near planes), exit = min(far planes), on four
// children at once. The exit is widened by three rounding errors, so a box never loses a hit that
// the exact numbers would have (Ize, "Robust BVH Ray Traversal", 2013).
import { Ray, rayInverseDirection } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";

// The boxes of four children: `minX[c]` is the low x of child c. A box with min > max is empty.
export struct RefitBvhNode { minX: vec4f, minY: vec4f, minZ: vec4f, maxX: vec4f, maxY: vec4f, maxZ: vec4f }
// The box around one item, 32 bytes. An item with min > max on any axis is absent.
export struct RefitBvhBounds { min: vec3f, max: vec3f }

// An empty slot in `order`.
export const REFIT_BVH_GAP: u32 = 0xffffffffu;
// `walk.first` at a node whose children are nodes.
export const REFIT_BVH_INNER: u32 = 0xffffffffu;
// The entry distance of a child the ray misses.
export const REFIT_BVH_MISS: f32 = 3.4e38;

// Where a walk is. `refitBvhStart` makes one and `refitBvhVisit` moves it on.
export struct RefitBvhWalk {
  origin: vec3f,
  tMin: f32,
  inverse: vec3f,
  // Lower it to the distance of each hit you accept, and the walk skips everything behind it.
  tMax: f32,
  // The node to read next. Meaningless once `done`.
  node: u32,
  done: bool,
  // After a visit to a leaf: the slot of its first item. Otherwise REFIT_BVH_INNER.
  first: u32,
  top: u32,
  inner: u32,
  depth: u32,
  // Each level leaves at most three nodes waiting: room for the ten levels the TypeScript allows.
  stack: array<u32, 32>,
}

// Begin a walk along `ray` through a tree of `nodeCount` nodes, usually `arrayLength(&nodes)`.
export fn refitBvhStart(ray: Ray, nodeCount: u32) -> RefitBvhWalk {
  var walk: RefitBvhWalk;
  walk.origin = ray.origin;
  walk.tMin = ray.tMin;
  walk.inverse = rayInverseDirection(ray.direction);
  walk.tMax = ray.tMax;
  walk.top = nodeCount % 4u;
  walk.inner = (nodeCount - walk.top) / 4u;
  walk.first = REFIT_BVH_INNER;
  walk.done = !(ray.tMin <= ray.tMax);
  if (walk.top == 2u) {
    walk.stack[0] = 1u;
    walk.depth = 1u;
  }
  return walk;
}

// Where the ray enters each of a node's four children, at least `tMin`, or REFIT_BVH_MISS.
export fn refitBvhEntry(node: RefitBvhNode, origin: vec3f, inverse: vec3f, tMin: f32, tMax: f32) -> vec4f {
  let x0 = (node.minX - origin.x) * inverse.x;
  let x1 = (node.maxX - origin.x) * inverse.x;
  let y0 = (node.minY - origin.y) * inverse.y;
  let y1 = (node.maxY - origin.y) * inverse.y;
  let z0 = (node.minZ - origin.z) * inverse.z;
  let z1 = (node.maxZ - origin.z) * inverse.z;
  let near = max(max(min(x0, x1), min(y0, y1)), max(min(z0, z1), vec4f(tMin)));
  let far = min(min(max(x0, x1), max(y0, y1)), max(z0, z1)) * 1.0000004;
  // An empty box is inside out, which the slabs alone would read as one that holds everything.
  return select(vec4f(REFIT_BVH_MISS), near, (near <= far) & (near <= vec4f(tMax)) & (node.minX <= node.maxX));
}

// Visit the node the walk asked for, `nodes[(*walk).node]`, and move on to the next one: the nearest
// child first. Returns where the ray enters each child. When `first` is a slot, those children are
// the items `order[first]` to `order[first + 3]`: test each one whose entry is at most `tMax`.
export fn refitBvhVisit(walk: ptr<function, RefitBvhWalk>, node: RefitBvhNode) -> vec4f {
  let near = refitBvhEntry(node, (*walk).origin, (*walk).inverse, (*walk).tMin, (*walk).tMax);
  let k = (*walk).node;
  if (k >= (*walk).inner) {
    (*walk).first = 4u * (k - (*walk).inner);
  } else {
    (*walk).first = REFIT_BVH_INNER;
    let child = 4u * k + (*walk).top;
    var best = 0u;
    for (var c = 1u; c < 4u; c++) { if (near[c] < near[best]) { best = c; } }
    if (near[best] < REFIT_BVH_MISS) {
      for (var c = 0u; c < 4u; c++) {
        if (c == best || near[c] == REFIT_BVH_MISS) { continue; }
        (*walk).stack[(*walk).depth] = child + c;
        (*walk).depth++;
      }
      (*walk).node = child + best;
      return near;
    }
  }
  if ((*walk).depth == 0u) {
    (*walk).done = true;
  } else {
    (*walk).depth--;
    (*walk).node = (*walk).stack[(*walk).depth];
  }
  return near;
}

// The box around a box with half extents `half`, turned by the unit quaternion `turn`.
export fn refitBvhBoxBounds(center: vec3f, half: vec3f, turn: vec4f) -> RefitBvhBounds {
  let q = turn.xyz;
  let x = vec3f(1.0, 0.0, 0.0) + 2.0 * cross(q, cross(q, vec3f(1.0, 0.0, 0.0)) + turn.w * vec3f(1.0, 0.0, 0.0));
  let y = vec3f(0.0, 1.0, 0.0) + 2.0 * cross(q, cross(q, vec3f(0.0, 1.0, 0.0)) + turn.w * vec3f(0.0, 1.0, 0.0));
  let reach = abs(x) * half.x + abs(y) * half.y + abs(cross(x, y)) * half.z;
  return RefitBvhBounds(center - reach, center + reach);
}
