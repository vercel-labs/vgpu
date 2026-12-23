# random-walk-subsurface

Light that enters wax, skin or marble, bounces around inside and comes out somewhere else, for path tracers.
It follows [Chiang, Kutz and Burley (2016)](https://media.disneyanimation.com/uploads/production/publication_asset/153/asset/siggraph2016SSS.pdf).

## Use
```wgsl
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "./random-walk-subsurface.wgsl";
@group(0) @binding(0) var<uniform> medium: SubsurfaceMedium;
// At a hit: start just below the surface. `entry` is three random numbers, `seed` one random integer.
var walk = randomWalkSubsurfaceStart(p - n * 1e-4, n, medium, entry, seed);
var hit: Hit;
while (!walk.done) {
  hit = trace(walk.ray); // your closest hit, no further than walk.ray.tMax
  walk = randomWalkSubsurfaceStep(walk, medium, hit.found, hit.t, dot(walk.ray.direction, hit.normal) > 0.0);
}
if (walk.escaped) { colour += walk.throughput * diffuseLightAt(hit); } // lit there as white and matte
```
```ts
import { subsurfaceMedium } from "./random-walk-subsurface";
pass.set({ medium: subsurfaceMedium({ colour: [0.8, 0.5, 0.35], radius: [0.05, 0.02, 0.01] }) });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `colour` | required | The colour a thick block shows in even light, linear, 0 to 0.99. |
| `radius` | required | How far light goes between bounces, per colour channel, in scene units. |
| `anisotropy` | 0 | Above 0 light keeps going forward and looks glassy, below 0 it turns back. −0.95 to 0.95. |
## Keep in mind
- The mesh must be closed, with outward normals. A walk that gets out through a gap ends and adds nothing.
- Large `radius` values and pale colours take the longest: a walk can bounce hundreds of times.
- The surface itself is matte. Add a glossy coat on top, as `translucent-statues` does.
- `subsurfaceReflectance(albedo)` gives the colour of a thick block, if you know the medium instead.
## Check
`pnpm exec vitest run apps/docs/registry/random-walk-subsurface`
