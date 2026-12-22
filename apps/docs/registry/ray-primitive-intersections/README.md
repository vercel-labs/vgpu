# ray-primitive-intersections

Tells where a ray first meets a triangle, a box, a sphere or a plane, for picking, ray tracing and shadow rays.
It follows [Möller and Trumbore (1997)](https://fileadmin.cs.lth.se/cs/Personal/Tomas_Akenine-Moller/pubs/raytri_tam.pdf) for triangles and the slab method of Kay and Kajiya (1986) for boxes.

## Use
```wgsl
import { Ray, rayAt, rayTriangle, raySphere, rayAabb } from "./ray-primitive-intersections.wgsl";
var ray = Ray(eye, 0.0, direction, 1e30);       // origin, tMin, direction, tMax
let s = raySphere(ray, center, radius);
if (s.hit) { ray.tMax = s.t; }                  // only nearer hits count from now on
let tri = rayTriangle(ray, a, b, c);
if (tri.hit) {
  let p = rayAt(ray, tri.t);
  let n = normalize(cross(b - a, c - a));
  let w = vec3f(1.0 - tri.u - tri.v, tri.u, tri.v); // weights of a, b, c
  let lit = !raySphere(Ray(p + n * 1e-3, 1e-4, toSun, 1e30), center, radius).hit;
}
let range = rayAabb(ray, boxMin, boxMax);       // a hit when range.x <= range.y
```
```ts
import { rayCreate, rayTriangleCpu } from "./ray-primitive-intersections";
const hit = rayTriangleCpu(rayCreate([0, 0, -1], [0, 0, 1]), [-1, -1, 0], [1, -1, 0], [-1, 1, 0]);
```
## Keep in mind
- Tests are two-sided: a triangle seen from behind is hit too; flip its normal towards the ray yourself.
- `t` is in units of the direction's length; normalise the direction if you want distances.
- Start shadow and bounce rays a little off the surface (`tMin` or an offset), or they hit their own surface.
- Neighbouring triangles can both miss a ray through their shared edge in rare cases: the test is not watertight.
- For many boxes, compute `rayInverseDirection` once and call `rayAabbSlabs`. `RayHit` holds a `bool`: repack it to store hits in a buffer.
## Check
```sh
pnpm exec vitest run apps/docs/registry/ray-primitive-intersections
```
