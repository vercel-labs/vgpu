# Caller-driven traversal trial

Use `steps.wgsl` without `access.wgsl` to read your own buffers. `loadTriangle(id)` below is yours; it returns a `SahBvhTriangle` in original triangle order.

```wgsl
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "./steps.wgsl";
var s = sahBvhStart(ray, arrayLength(&tree), false);
while (!s.done) {
  if (s.first < s.end) {
    let id = ids[s.first];
    s = sahBvhTriangleStep(s, id, loadTriangle(id));
  } else {
    s = sahBvhStep(s, tree[s.node]);
  }
}
let hit = s.best;
```

For shadow rays, pass `true` instead of `false` and read `s.best.id != 0xffffffffu`. The half-open range indexes the permutation, not the input triangles. A pending leaf can still have work when `s.node` equals the node count. Stop only at `s.done`; do not advance the cursors yourself.
