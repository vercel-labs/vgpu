# parallax-occlusion-mapping

Shift texture coordinates into a height field and check how much light the ridges block.
The method follows [Tatarchuk’s 2006 chapter](https://advances.realtimerendering.com/s2006/Chapter5-Parallax_Occlusion_Mapping_for_detailed_surface_rendering.pdf).

## Use
```wgsl
import { parallaxOcclusionStart, parallaxOcclusionStep, parallaxOcclusionOffset,
  parallaxSelfShadowStart, parallaxSelfShadowStep, parallaxSelfShadow } from "./parallax-occlusion-mapping.wgsl";
var ray = parallaxOcclusionStart(view, 0.06, 8u, 32u);
while (!ray.done) {
  ray = parallaxOcclusionStep(ray, heightAt(uv + ray.offset));
}
let hit = uv + parallaxOcclusionOffset(ray);
var lightRay = parallaxSelfShadowStart(light, ray.depth, 0.06, 8u);
while (!lightRay.done) {
  lightRay = parallaxSelfShadowStep(lightRay, heightAt(hit + lightRay.offset));
}
let visibility = parallaxSelfShadow(lightRay);
```

With a texture, take derivatives before the loop:
```wgsl
let dx = dpdx(uv);
let dy = dpdy(uv);
// Inside the loop, replace heightAt(...) with:
let h = textureSampleGrad(map, samp, uv + ray.offset, dx, dy).r;
```
## Keep in mind
- Shadows use this item’s inverse-distance weighting, not the chapter’s seven fixed taps.
- For the test sinusoid start at 32 intervals: at z = 0.36 all errors stay below 0.02 depth, but at z = 0.06 errors above 0.05 occur in 55% of rays at 8, 6.2% at 32 and 1.5% at 64.
- Supply unit directions from the surface in tangent space, with +Z out; height 1 is the top and 0 the valley.
- Use explicit gradients or a fixed texture level in the loops and handle UVs outside your map.
- This does not move silhouettes or write depth; grazing rays are limited below z = 0.05 and narrow peaks can be missed.
- Budget one more height lookup than the view interval count, then one per light step.

## Check
```sh
pnpm exec vitest run apps/docs/registry/parallax-occlusion-mapping
```
