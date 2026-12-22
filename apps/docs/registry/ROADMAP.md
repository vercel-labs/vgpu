# Registry roadmap: primitives screened for commercial use

This is a plan for the next primitives of the registry: which techniques, from which sources, in
which order, and with which examples. Each candidate has been screened for commercial use: patents
on the technique, licences of anything an implementation would copy, and names it must not use. No
primitive is implemented here.

The registry holds at most 150 primitives (the maintainer raised the cap from 100 on 2026-12-13).
As of 2026-12-18, the registry has 93 primitives, leaving room for 57 (see [Built so far](#built-so-far)).
A primitive follows a paper where one exists. Where an example needs
something no candidate here gives, it builds an original primitive, with no paper: designed for
many projects, and shipping everything a paper-based primitive ships (see
[Primitives an example needs](./README.md#primitives-an-example-needs) in the registry README).
The screening holds for both: an original primitive is nothing from the
[avoided table](#not-to-be-proposed-again-without-new-evidence) in any form, copies no code
without its licence and notice, and stops on a method recognised as patented.

> **This is an engineering screening, not legal advice.** It records what was searched, what was
> found and where, from 2026-12-12 through 2026-12-17. Patent status comes from the Google Patents legal-status field,
> which Google itself calls "an assumption, not a legal conclusion". Searches covered mainly United
> States patents and were done by keyword, title, inventor and assignee; a search that found nothing
> is not proof that nothing exists. Before a primitive is published, its row should be checked again,
> and anything marked `unsure` needs a person with legal training. A check of the built items on
> 2026-12-17 changed several verdicts: see [Built items awaiting review](#built-items-awaiting-review).

## Contents

1. [Summary](#summary)
2. [How the screening was done](#how-the-screening-was-done)
3. [The candidates](#the-candidates), one table per family
4. [The screening, candidate by candidate](#the-screening-candidate-by-candidate)
5. [Not to be proposed again without new evidence](#not-to-be-proposed-again-without-new-evidence)
6. [What a primitive must ship](#what-a-primitive-must-ship)
7. [Waves](#waves)
8. [Adding ten primitives at once without conflicts](#adding-ten-primitives-at-once-without-conflicts)
9. [What is still open](#what-is-still-open)

## Summary

The original screening covered 99 candidates, beside the 7 primitives that predate this roadmap.

| Verdict | Count | Where |
| --- | --- | --- |
| `clear` | 73 | in the waves |
| `clear with attribution` | 5 | in the waves |
| `avoid` | 9 | [own table](#not-to-be-proposed-again-without-new-evidence) |
| `unsure` | 12 | [own table](#not-to-be-proposed-again-without-new-evidence) |

The initial screening opened 61 of the 78 cleared candidates’ sources. Five more were read
for waves 5 and 6: Batcher, Nishita et al., Strugar, Lorensen and Cline, and Gibson. The remaining
12 **(source not opened)** labels describe gaps in the original screening, not a build queue.
For built items, see each `meta.ts` for the source and derivation actually used.

The cleared candidates form six waves. Wave 1 is the foundations (hashing, noise, sampling, the GGX
terms, ray intersections); wave 2 is lighting, materials and the sky; wave 3 is ray tracing,
distance fields and 2D light with text. The vegetation family (grass) was screened later the same
day; its first two primitives are [proposed apart from the waves](#vegetation-what-to-build-first),
since they need only `pcg-hash` and `improved-perlin-noise` from wave 1. The stylised-rendering family
(cel shading, outlines, painterly filters) was screened on 2026-12-13; its first four primitives are
[proposed apart as well](#stylised-rendering-what-to-build-first).

### Built so far

Count one `*/meta.ts` with `kind: 'primitive'` per registry folder, excluding examples.
The additions since the 89-primitive [stylised rendering](#stylised-rendering) milestone are
[card grass](./card-grass/README.md) (`crossed-quad-grass`), [implicit viscosity](./implicit-viscosity/README.md),
[concentric shells](./concentric-shells/README.md) and [length-preserving wind bend](./length-preserving-wind-bend/README.md).

| Group | Before this round | Net change | On `canary` |
| --- | --- | --- | --- |
| Primitives that predate this roadmap | 7 | 0 | 7 |
| Cleared candidates | 72 | 2 | 74 |
| Binary `surface-nets` (narrower than the original proposal) | 1 | 0 | 1 |
| Follow-up rows (`adaptive-cloud-layer`) | 1 | 0 | 1 |
| [Original primitives](#original-primitives) | 7 | 1 | 8 |
| Later primitives from a paper (`interior-mapping`, `implicit-viscosity`) | 1 | 1 | 2 |
| **Built** | **89** | **4** | **93 of 150** |

Two cleared candidates remain unbuilt, both in [vegetation](#vegetation):
`stochastic-density-lod` and `tiled-blade-lod`.

On 2026-12-17 `scalable-ambient-obscurance` (a cleared candidate) was removed and `depth-point-obscurance`
(an original primitive) added, which leaves the total unchanged; see
[Built items awaiting review](#built-items-awaiting-review).
The original scalar-field proposal for `surface-nets` is now `unsure`; the binary implementation
counts once. The [summary](#summary) preserves the initial verdicts.

### Built items awaiting review

A check on 2026-12-17 of what is on `canary` found three kinds of problem. The [summary](#summary)
keeps the initial verdicts; this section and each `meta.ts` hold the current ones.

- **A patent the screening had not found.** `scalable-ambient-obscurance` was removed
  ([table](#not-to-be-proposed-again-without-new-evidence)) and the original primitive
  `depth-point-obscurance` replaced it in `city-at-dusk`, `courtyard` and `evening-gust`.
- **`clear` verdicts that rested on reading the claims of active patents.** These items stay on
  `canary` with the verdict `unsure` in their `meta.ts` until a person with legal training has read
  the patents their rows name. `unsure` here is not a finding about the item either way.

  | Item | Patents its row tells it apart from |
  | --- | --- |
  | `boids`, `sph-fluid`, `bezier-blade-grass` | US7616204B2 (motion updates) |
  | `shoreline-mask` | US8878856B1 |
  | `adaptive-cloud-layer` | US8049752B2; CN118037920A |
  | `interior-mapping` | US10380790B2 / EP3238179B1; US12293452B2 |
  | `cdlod-terrain` | US11978162B2; US11232630B2 |
  | `strand-anisotropic-highlights` | CN106815883B |
  | `banded-diffuse-ramp` | CN107749077B |
  | `temporal-reprojection-aa` | US10116916; US11216916 |
  | `depth-point-obscurance` | US9111393B2; US8878849B2; US8698805B1 |

- **Instanced ray queries (2026-12-22).** `instanced-bvh` shares whole mesh trees and refits
  instance bounds on the CPU. Its [screening](instanced-bvh/meta.ts) records active patents on
  instance traversal, transforms and refitting. Keep it inspection-only pending legal review.

- **Patents found by a second search.** On 2026-12-17 every built primitive was searched again in the
  USPTO full-text database, by the authors of its sources as inventors and by the technique's words in
  claims. For the four items below it returned patents their rows had not named, or could not confirm
  what a row relied on; they stay on `canary` with the verdict `unsure`. `shoreline-mask`,
  `owen-scrambled-sobol`, `mis-path-tracer`, `boids`, `sph-fluid` and `bezier-blade-grass` were changed
  in response instead, and their rows say how. The search's other results are not recorded in this file.

  | Item | Patent | Filed | What the item implements |
  | --- | --- | --- | --- |
  | `blelloch-scan` | US8417735B1; US7877573B1; US7725518B1 | 2007 | Blelloch, 1990 |
  | `bitonic-sort` | US12541366B2 | 2023 | Batcher, 1968 |
  | `luma-edge-aa` | US9710894B2 | 2013 | Lottes, white paper, 2009 |
  | `quadratic-glyph-coverage` | US10373352B1 | 2018 | Lengyel, 2017. Its row relies on the author's announcement of 2026-03-17 that the patent was dedicated to the public domain; that was not confirmed in patent office records. |

- **Published code recorded as not copied.** `ggx-vndf-sampling` carried a transliteration of a
  listing from a paper under CC BY-ND 3.0, a licence that does not allow adaptations; its sampler was
  rewritten from the paper's geometry. `pcg-hash` reproduces four published hashes; it now carries
  the MIT notices of the code their authors publish. `bruneton-precomputed-scattering` and `oklab-color`
  recorded the values they take and their licences but carried no notice in the installed files; they do
  now.

## How the screening was done

- **Sources.** The link in each row is the paper's own page, the author's copy, the venue, or the
  authors' repository, and it was opened (the first page read) unless the row says **(source not
  opened)**.
- **Patents.** For each technique: a search by title, authors, assignee and the technique's words on
  Google Patents and Justia, then the patent's own Google Patents page when one was found, for its
  assignee, priority date, status and expiry. Verdicts follow the brief: `clear` when no patent was
  found or the patent has expired; `avoid` when an active patent covers the technique; `unsure` when
  something could not be established. Since 2026-12-17: search by the paper's authors and their
  employers at the time as well as by the technique's words, because a patent need not be titled after
  the paper (`scalable-ambient-obscurance`). A verdict that tells an item apart from an active patent by
  reading its claims is `unsure`, not `clear`: that reading is for a person with legal training.
- **Copied material.** An algorithm described in a paper may be implemented from the paper. Tables,
  fitted coefficients, lookup data and code that an implementation would copy carry their own licence,
  recorded in the row. Code published on blogs or shader-sharing sites without a licence is not copied:
  the primitive is written from the description.
- **Names.** Product names and marks of other companies are not used as an item's name; the slug is
  named after the technique.
- **Budget.** About 200 web requests out of the 300 allowed, about 45 more for the vegetation
  family, and about 60 for the stylised-rendering family.

## The candidates

Columns: **Slug** (proposed, named after the technique); **Gives** (what a user gets); **Source** (a
link that was opened, unless marked); **Exports** (WGSL, TypeScript, passes); **Uses** (other
primitives); **Size** (S, M, L); **Verdict** (details in the [screening](#the-screening-candidate-by-candidate)).

"Exists in example `<slug>`" means the technique already runs in a gallery example of
`apps/docs/registry/examples/` and can be extracted from it, as `sky-view-lut` was from `atmosphere`.

The 7 primitives that predate this roadmap are not repeated: `fft-ocean`, `gerstner-waves`, `jacobian-foam`,
`microfacet-water`, `pyramid-bloom`, `raymarched-cloud-layer`, `sky-view-lut`.

### Utilities: hashing, sampling, colour, encodings, scans

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `pcg-hash` | Fast, well-distributed integer hashes and uniform floats for per-pixel and per-thread randomness; replaces the hash of `@vgpu/wgsl-std`. | Jarzynski, Olano, [Hash Functions for GPU Rendering](https://jcgt.org/published/0009/03/02/paper.pdf), JCGT 9(3), 2020 | WGSL `pcgHash(u32)`, `pcgHash3d(vec3u)`, `pcgHash4d(vec4u)`, `pcgHashToUnit(u32) -> f32`; TS CPU twins | none | S | clear with attribution |
| `owen-scrambled-sobol` | Sobol points with fixed dimension groups and nested coordinate swaps. | Burley, [Practical Hash-based Owen Scrambling](https://jcgt.org/published/0009/04/01/paper.pdf), JCGT 9(4), 2020; Joe, Kuo, [Sobol direction numbers](https://web.maths.unsw.edu.au/~fkuo/sobol/), 2008 | WGSL `sobolOwen(index, dimension, seed) -> f32`, `sobolOwen2d`, `sobolOwen4d`, `sobolOwenGroup`; TS twins | `pcg-hash` | S | unsure |
| `oklab-color` | A perceptual colour space for gradients, palettes and colour grading without hue shifts. | Ottosson, [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/), 2020 | WGSL `oklabFromLinearSrgb`, `linearSrgbFromOklab`, `oklchFromOklab`, `oklabMix`; TS twins | none | S | clear with attribution |
| `blelloch-scan` | Prefix sums and stream compaction over storage buffers: the building block of compaction, counting sorts and spatial grids. | Blelloch, [Prefix Sums and Their Applications](https://www.cs.cmu.edu/~guyb/papers/Ble93.pdf), CMU, 1990 | passes: reduce, scan, add; TS `createBlellochScan(gpu, { maxCount })` with `encode(frame, input, output)` | none | M | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `octahedral-encoding` | Unit vectors in two numbers (normals in a G-buffer) and square maps of the sphere (probes). **(source not opened)** | Cigolle, Donow, Evangelakos, Mara, McGuire, Meyer, A Survey of Efficient Representations for Independent Unit Vectors, JCGT 3(2), 2014, `jcgt.org/published/0003/02/01/` (PDF over the download limit, page rendered empty) | WGSL `octEncode`, `octDecode`, `octWrap` | none | S | clear |
| `bitonic-sort` | **[Built](./bitonic-sort/meta.ts).** Sort unsigned key/value pairs by key, then value, using a comparison network. | Batcher, [Sorting networks and their applications](https://www.cs.kent.edu/~batcher/sort.pdf), AFIPS 1968, p. 309 | passes: bitonic step; TS `createBitonicSort(gpu, { count })` | none | M | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `sh-irradiance` | Diffuse light from an environment in nine numbers per colour, for ambient light and probes. | Ramamoorthi, Hanrahan, [An Efficient Representation for Irradiance Environment Maps](https://cseweb.ucsd.edu/~ravir/papers/envmap/envmap.pdf), SIGGRAPH 2001 | WGSL `shIrradiance(coefficients, normal)`, `shBasis9(direction)`, struct `ShL2`; passes: projection of a cube or equirectangular map; TS `createShProjection`, CPU `shProject` | none | M | clear |
| `depth-pyramid-culling` | A max-depth pyramid and a compute pass that culls instances hidden behind what was drawn. **(source not opened)** | Greene, Kass, Miller, Hierarchical Z-Buffer Visibility, SIGGRAPH 1993 | WGSL `depthPyramidVisible(bounds, ...)`; passes: downsample, cull; TS `createDepthPyramid` | none | M | clear |

### Noise and procedural patterns

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `improved-perlin-noise` | 2D and 3D gradient noise with analytic derivatives, and fractal sums of it; replaces the noise of `@vgpu/wgsl-std`. | Perlin, [Improving Noise](https://mrl.cs.nyu.edu/~perlin/paper445.pdf), SIGGRAPH 2002 | WGSL `perlinNoise2`, `perlinNoise3`, `perlinNoise3Gradient`, `perlinFbm3`; TS CPU twin | none | S | clear |
| `simplex-noise` | 2D, 3D and 4D simplex noise (cheaper in 3D and 4D, no axis artefacts), with gradients. | Perlin, [US6867776B2](https://patents.google.com/patent/US6867776B2/en), "Standard for perlin noise", filed 2002 | WGSL `simplexNoise2`, `simplexNoise3`, `simplexNoise4`, `simplexNoise3Gradient`; TS CPU twin | none | S | clear |
| `cellular-noise` | Distance-to-feature-point noise (F1, F2, edges) for cells, stones, cracks and cloud shapes. **(source not opened)** | Worley, A Cellular Texture Basis Function, SIGGRAPH 1996 (author host did not resolve) | WGSL `cellularNoise2`, `cellularNoise3` returning F1, F2 and the cell id; tiling variants | `pcg-hash` | S | clear |
| `curl-noise` | Divergence-free velocity fields for smoke, dust and particles that swirl without sinks. Exists in example `atmosphere` (`curl-noise.wgsl`). | Bridson, Hourihan, Nordenstam, [Curl-Noise for Procedural Fluid Flow](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf), SIGGRAPH 2007 | WGSL `curlNoise3(position, time) -> vec3f` | `improved-perlin-noise` | S | clear |
| `histogram-preserving-tiling` | A texture repeated over a terrain or wall without visible tiling, keeping its contrast. **(source not opened)** | Heitz, Neyret, High-Performance By-Example Noise using a Histogram-Preserving Blending Operator, PACMCGIT 1(2), 2018 | WGSL `tilingSample(...)`; TS CPU pre-process (Gaussianised texture and inverse lookup) | `pcg-hash` | M | clear |

### Sky and atmosphere

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `aerial-perspective-volume` | Haze and light scattered between the camera and distant objects, from the same atmosphere as the sky. Exists in example `atmosphere` (`aerial-lut.wgsl`). | Hillaire, A Scalable and Production Ready Sky and Atmosphere Rendering Technique, EGSR 2020, [author's list](https://sebh.github.io/publications/) | WGSL `aerialPerspectiveApply(color, uvw, ...)`; passes: 32 x 32 x 32 compute; TS `createAerialPerspective` | `sky-view-lut` | M | clear |
| `hosek-wilkie-sky` | A cheap analytic clear sky fitted to measured simulations, with turbidity and ground albedo; a second sky model to compare with `sky-view-lut`. | Hosek, Wilkie, An Analytic Model for Full Spectral Sky-Dome Radiance, SIGGRAPH 2012, and Adding a Solar Radiance Function to the Hosek Skylight Model, CG&A 2013, [project page](https://cgg.mff.cuni.cz/projects/SkylightModelling/) | WGSL `hosekWilkieRadiance(state, theta, gamma)`, struct `HosekWilkieState`; TS `hosekWilkieState({ turbidity, albedo, sunElevation })` | none | M | clear with attribution |
| `bruneton-precomputed-scattering` | Sky and planet seen from the ground up to orbit, from precomputed 4D scattering tables. | Bruneton, Neyret, Precomputed Atmospheric Scattering, EGSR 2008, [2017 implementation page](https://ebruneton.github.io/precomputed_atmospheric_scattering/) | WGSL lookups; passes: transmittance, scattering orders; TS `createPrecomputedScattering` | none | L | clear with attribution |
| `nishita-single-scatter` | **[Built](./nishita-single-scatter/meta.ts).** Single scattering from orbit or inside the atmosphere, integrating both optical paths directly. | Nishita, Sirai, Tadamura, Nakamae, [Display of the Earth Taking into Account Atmospheric Scattering](http://nishitalab.org/user/nis/cdrom/sig93_nis.pdf), SIGGRAPH 1993, §4 | WGSL `nishitaSingleScatter(origin, direction, sun, ...)`; TS CPU twin | none | S | clear |
| `froxel-volumetric-fog` | Height and volume fog with shafts from the sun and local lights, in a volume aligned with the camera. | Wronski, Volumetric Fog, SIGGRAPH 2014 Advances course, [course page](https://advances.realtimerendering.com/s2014/index.html); Hillaire, [Physically-based and Unified Volumetric Rendering](https://www.ea.com/frostbite/news/physically-based-unified-volumetric-rendering-in-frostbite), SIGGRAPH 2015 | passes: inject, integrate; WGSL `froxelFogApply`; TS `createFroxelFog` | `sky-view-lut`, `pcg-hash` | M | clear |

### Clouds and volumetrics

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `perlin-worley-cloud-noise` | The tiling 3D noise volumes that shape and erode clouds (base shape and detail). Exists in example `atmosphere` (`cloud-shape-noise.wgsl`). **(depends on `cellular-noise`, whose source was not opened)** | Schneider, [The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn](https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn), SIGGRAPH 2015 | passes: bake 128^3 and 32^3 volumes; WGSL `perlinWorley3`; TS `createCloudNoise` | `improved-perlin-noise`, `cellular-noise` | M | clear |

`froxel-volumetric-fog` (above) and the existing `raymarched-cloud-layer` complete this family.

### Ray tracing and distance fields

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `ray-primitive-intersections` | Ray against triangle, box, sphere and plane, with distances and barycentrics. | Möller, Trumbore, [Fast, Minimum Storage Ray/Triangle Intersection](https://fileadmin.cs.lth.se/cs/Personal/Tomas_Akenine-Moller/pubs/raytri_tam.pdf), JGT 1997; Williams, Barrus, Morley, Shirley, [An Efficient and Robust Ray-Box Intersection Algorithm](https://people.csail.mit.edu/amy/papers/box-jgt.pdf), JGT 2005 | WGSL `rayTriangle`, `rayAabb`, `raySphere`, `rayPlane`, structs `Ray`, `RayHit`; TS CPU twins | none | S | clear |
| `sah-bvh` | A bounding volume hierarchy built on the CPU with the binned surface area heuristic, and a WGSL traversal for closest and any hit. | Wald, [On fast Construction of SAH-based Bounding Volume Hierarchies](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf), IEEE RT 2007 | TS `buildSahBvh(positions, indices, { bins })` returning a flat node array; WGSL `sahBvhClosestHit`, `sahBvhAnyHit` | `ray-primitive-intersections` | L | clear |
| `mis-path-tracer` | The core of a progressive path tracer: light and BSDF sampling combined by multiple importance sampling, Russian roulette, accumulation. | Veach, [Robust Monte Carlo Methods for Light Transport Simulation](https://graphics.stanford.edu/papers/veach_thesis/), Stanford, 1997 | WGSL `misPowerHeuristic`, `misPathTracerBounce`; passes: trace, accumulate; TS `createMisPathTracer` | `sah-bvh`, `ray-primitive-intersections`, `ggx-microfacet-brdf`, `ggx-vndf-sampling`, `owen-scrambled-sobol` | L | unsure |
| `sdf-operators` | Distance functions of primitives and their combinations (union, subtraction, smooth blends), and normals from a distance field. | Hart, [Sphere Tracing](https://graphics.stanford.edu/courses/cs348b-20-spring-content/uploads/hart.pdf), The Visual Computer, 1996 | WGSL `sdfSphere`, `sdfBox`, `sdfCapsule`, `sdfTorus`, `sdfUnion`, `sdfSmoothUnion`, `sdfSubtract`, `sdfNormal` | none | S | clear |
| `sphere-tracing` | A robust ray march of a distance field with over-relaxation and hit refinement. Exists in examples `glass-sculpture`, `raymarched-fractal`, `clipping`. | Hart, [Sphere Tracing](https://graphics.stanford.edu/courses/cs348b-20-spring-content/uploads/hart.pdf), 1996 | WGSL `sphereTraceStart`, `sphereTraceStep` around the caller's own distance field (step functions, see [below](#what-a-primitive-must-ship)) | `sdf-operators` | S | clear |
| `sdf-soft-shadows` | Soft shadows with a penumbra from a single ray through a distance field. | Quilez, [Soft shadows in raymarched SDFs](https://iquilezles.org/articles/rmshadows/), 2010, with a later refinement credited there | WGSL `sdfSoftShadow(...)` | `sdf-operators` | S | clear |
| `interior-mapping` | A room behind a flat opening with no geometry: a sightline traced through one box-shaped cell gives the wall, floor or ceiling it reaches and coordinates on it, and a nearer plane parallel to the opening carries a foreground layer. Built for an example, screened 2026-12-14 ([#642](https://github.com/vercel-labs/vgpu/pull/642)). | van Dongen, [Interior Mapping](https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf), 2008 | WGSL `interiorMappingSlope`, `interiorMappingHit`, `interiorMappingLayer`, `interiorMappingSample`, structs `InteriorMappingHit`, `InteriorMappingLayer`; TS CPU twins | none | S | unsure, built ([awaiting review](#built-items-awaiting-review)) |

### Ambient occlusion

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `depth-point-obscurance` | Screen-space ambient obscurance from twelve surface points around each pixel, read from one full-resolution depth image. Original, built 2026-12-17 in place of `scalable-ambient-obscurance`. | [original](./depth-point-obscurance/meta.ts); the quantity is the obscurance of Zhukov, Iones, Kronin, An Ambient Light Illumination Model, EGWR 1998 | WGSL `depthPointObscuranceEstimate`, `depthPointObscuranceTerm`, struct `DepthPointObscuranceSettings`; passes: estimate, filter; TS `createDepthPointObscurance` | none | M | unsure, built ([awaiting review](#built-items-awaiting-review)) |

Horizon-based and volumetric screen-space AO are not cleared, and `scalable-ambient-obscurance` was built and then removed ([table](#not-to-be-proposed-again-without-new-evidence)).
Ray-traced AO comes from `mis-path-tracer` with one bounce and needs no item of its own.

### Global illumination

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `jump-flood` | Voronoi diagrams and distance fields of an image in log2(N) passes. Exists in examples `radiance-cascades`, `agent-radiance-cascades`, `particle-orbit`. | Rong, Tan, [Jump Flooding in GPU with Applications to Voronoi Diagram and Distance Transform](https://www.comp.nus.edu.sg/~tants/jfa/i3d06.pdf), I3D 2006 | passes: seed, step, distance; TS `createJumpFlood(gpu, { size })` | none | M | clear |
| `radiance-cascades-2d` | Real-time 2D global illumination with soft shadows from any emitter and occluder. Exists in examples `radiance-cascades`, `agent-radiance-cascades`. | Sannikov, [Radiance Cascades: A Novel Approach to Calculating Global Illumination](https://github.com/Raikiri/RadianceCascadesPaper), draft 2023 | passes: cascades, merge, resolve; TS `createRadianceCascades2d` | `jump-flood` | M | clear |

`sh-irradiance` (utilities) gives the probe encoding for static 3D global illumination.

### Shadows

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `pcss-shadows` | Percentage-closer filtering and soft shadows that harden near contact, from one shadow map. Shadow maps exist in example `marble-machine`. | Fernando, [Percentage-Closer Soft Shadows](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf), 2005 | WGSL `pcfShadow`, `pcssShadow`, Poisson disc constants | none | S | clear |
| `moment-shadow-mapping` | Shadow maps that can be blurred and mipmapped (soft, no acne), from four depth moments. | Peters, Klein, [Moment Shadow Mapping](https://momentsingraphics.de/I3D2015.html), I3D 2015 | WGSL `momentShadowEncode`, `momentShadow`; passes: blur; TS `createMomentShadowMap` | none | M | clear |
| `variance-shadow-maps` | The two-moment ancestor of the above: cheaper, with light bleeding. **(source not opened)** | Donnelly, Lauritzen, Variance Shadow Maps, I3D 2006 (author host did not resolve) | WGSL `varianceShadowEncode`, `varianceShadow` | none | S | clear |
| `parallel-split-shadow-maps` | Cascaded shadow maps for large scenes: frustum splits, light matrices, cascade selection and blending. **(source not opened)** | Zhang, Sun, Xu, Lun, Parallel-Split Shadow Maps for Large-scale Virtual Environments, VRCIA 2006 | TS `parallelSplitShadowSplits(camera, light, count)`; WGSL `parallelSplitShadowSelect` | none | M | clear |

### Surface shading and materials

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `ggx-microfacet-brdf` | The terms of a physically based BRDF: GGX distribution, height-correlated Smith visibility, Schlick Fresnel, Burley diffuse, anisotropy. Extracted from `microfacet-water`. | Walter, Marschner, Li, Torrance, [Microfacet Models for Refraction through Rough Surfaces](https://www.graphics.cornell.edu/~bjw/microfacetbsdf.pdf), EGSR 2007; Heitz 2014, Schlick 1994, Burley 2012 as cited in `microfacet-water/meta.ts` | WGSL `ggxDistribution`, `ggxVisibility`, `schlickFresnel`, `burleyDiffuse`, `ggxSpecular`; TS CPU twins | none | S | clear |
| `ggx-vndf-sampling` | Importance sampling of the GGX visible normals, with its pdf, for path tracing and prefiltering. | Heitz, [Sampling the GGX Distribution of Visible Normals](https://jcgt.org/published/0007/04/01/paper.pdf), JCGT 7(4), 2018 | WGSL `ggxSampleVisibleNormal`, `ggxVisibleNormalPdf` | `ggx-microfacet-brdf` | S | clear |
| `split-sum-ibl` | Image-based lighting: prefiltered specular mips of an environment and the BRDF table, for any roughness. | Karis, Real Shading in Unreal Engine 4, SIGGRAPH 2013 course, [course page](https://blog.selfshadow.com/publications/s2013-shading-course/) | passes: prefilter, BRDF table; WGSL `splitSumSpecular`, `splitSumDfg`; TS `createSplitSumIbl(gpu, { environment })` | `ggx-microfacet-brdf`, `ggx-vndf-sampling`, `owen-scrambled-sobol` | M | clear |
| `multiscatter-energy-compensation` | Rough metals that keep their brightness: the energy single-scattering GGX loses, added back. | Kulla, Conty, Revisiting Physically Based Shading at Imageworks, SIGGRAPH 2017 course, [course page](https://blog.selfshadow.com/publications/s2017-shading-course/) | WGSL `multiscatterCompensation(dfg, f0)` | `split-sum-ibl` | S | clear |
| `charlie-sheen` | A sheen lobe for cloth and velvet. | Sheen supplemental of Kulla, Conty, SIGGRAPH 2017 course, [course page](https://blog.selfshadow.com/publications/s2017-shading-course/) | WGSL `charlieSheenDistribution`, `charlieSheenVisibility`, `charlieSheenAlbedo` | none | S | clear |
| `thin-film-iridescence` | Soap-bubble, oil and anodised-metal colours from a thin layer over the surface. | Belcour, Barla, [A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence](https://belcour.github.io/blog/research/publication/2017/05/01/brdf-thin-film.html), SIGGRAPH 2017 | WGSL `thinFilmFresnel(cosTheta, thickness, etaFilm, etaBase)` | `ggx-microfacet-brdf` | M | clear |
| `ltc-area-lights` | Rectangle, polygon, line and disc lights on GGX surfaces, with correct highlights and no noise. | Heitz, Dupuy, Hill, Neubelt, Real-Time Polygonal-Light Shading with Linearly Transformed Cosines, SIGGRAPH 2016, [code and tables](https://github.com/selfshadow/ltc_code) | WGSL `ltcRectLight`, `ltcPolygonLight`, `ltcLineLight`, `ltcDiscLight`; TS table loader | `ggx-microfacet-brdf` | M | clear with attribution |
| `parallax-occlusion-mapping` | Depth inside a flat surface from a height map, with self-occlusion. **(source not opened)** | Tatarchuk, Dynamic Parallax Occlusion Mapping with Approximate Soft Shadows, I3D 2006 | WGSL `parallaxOcclusionOffset`, `parallaxSelfShadow` | none | S | clear |
| `dual-quaternion-skinning` | Skinned meshes whose joints do not collapse when twisted. | Kavan, Collins, Žára, O'Sullivan, [Skinning with Dual Quaternions](https://users.cs.utah.edu/~ladislav/kavan07skinning/kavan07skinning.html), I3D 2007 | WGSL `dualQuaternionBlend`, `dualQuaternionTransform`; TS joint matrix to dual quaternion | none | S | clear |

### Post-processing

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `filmic-tone-curves` | Tone curves to choose from: extended Reinhard, a filmic curve, and a neutral curve that keeps product colours; replaces the tone map of `@vgpu/wgsl-std`. | Reinhard, Stark, Shirley, Ferwerda, [Photographic Tone Reproduction for Digital Images](https://www-old.cs.utah.edu/docs/techreports/2002/pdf/UUCS-02-001.pdf), 2002; Hable, [Filmic Tonemapping Operators](http://filmicworlds.com/blog/filmic-tonemapping-operators/), 2010; [PBR Neutral](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral), 2024 | WGSL `reinhardExtended`, `hableFilmic`, `pbrNeutral`, `toneCurveInverse` where defined | none | S | clear |
| `luma-edge-aa` | One-pass post-process anti-aliasing on luma edges. Exists in example `anti-aliasing`. | Lottes, [FXAA](https://developer.download.nvidia.com/assets/gamedev/files/sdk/11/FXAA_WhitePaper.pdf), white paper, 2009 | WGSL `lumaEdgeAa(...)`; passes: one full-screen pass; TS `createLumaEdgeAa` | none | S | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `subpixel-morphological-aa` | Pattern-based edge anti-aliasing in three passes, sharper than the above. | Jimenez, Echevarria, Sousa, Gutierrez, SMAA: Enhanced Subpixel Morphological Antialiasing, Eurographics 2012, [code and textures](https://github.com/iryoku/smaa) | passes: edges, blend weights, blend; TS `createSubpixelMorphologicalAa` with its area and search textures | none | L | clear with attribution |
| `temporal-reprojection-aa` | Temporal anti-aliasing: jittered frames reprojected and clamped to the neighbourhood; also the accumulator of progressive renders. | Karis, High-Quality Temporal Supersampling, SIGGRAPH 2014 Advances course, [course page](https://advances.realtimerendering.com/s2014/index.html) | passes: resolve; WGSL `temporalClampYCoCg`, jitter sequence; TS `createTemporalReprojectionAa` | none | M | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `bokeh-gather-dof` | Depth of field with shaped bokeh, near and far fields kept apart. | Jimenez, Next Generation Post Processing in Call of Duty: Advanced Warfare, SIGGRAPH 2014 Advances course, [course page](https://advances.realtimerendering.com/s2014/index.html) | passes: circle of confusion, gather, composite; TS `createBokehGatherDof` | none | M | clear |
| `motion-blur-reconstruction` | Per-pixel motion blur from velocities, with tile-max and neighbour-max tiles. **(source not opened)** | McGuire, Hennessy, Bukowski, Osman, A Reconstruction Filter for Plausible Motion Blur, I3D 2012 (project page rendered empty) | passes: tile max, neighbour max, gather; TS `createMotionBlurReconstruction` | none | M | clear |
| `edge-adaptive-upscale` | Spatial upscaling from a lower render resolution with edge reconstruction, then contrast-adaptive sharpening. | AMD, [FSR 1](https://gpuopen.com/fidelityfx-superresolution/) (Edge-Adaptive Spatial Upsampling and Robust Contrast-Adaptive Sharpening), 2021 | passes: upsample, sharpen; TS `createEdgeAdaptiveUpscale` | none | M | clear with attribution |

`pyramid-bloom` (on `canary`) completes this family.

### Water

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `tma-wave-spectrum` | An ocean spectrum with water depth, directional spreading and swell, as an alternative to the spectrum inside `fft-ocean`. **(source not opened)** | Horvath, Empirical Directional Wave Spectra for Computer Graphics, DigiPro 2015, doi 10.1145/2791261.2791267 (the venue page refused the request) | WGSL `tmaSpectrum(k, ...)`, `directionalSpreading`; TS spectrum parameters | `fft-ocean` | S | clear |

The four water primitives on `canary` cover the rest of this family.

### Terrain

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `geometry-clipmaps` | Terrain to the horizon: nested grids centred on the camera, updated as it moves. | Losasso, Hoppe, [Geometry clipmaps: Terrain rendering using nested regular grids](https://hhoppe.com/proj/geomclipmap/), SIGGRAPH 2004 | TS `createGeometryClipmaps(gpu, { levels, size })`; WGSL `clipmapVertex`, `clipmapBlend` | none | M | clear |
| `cdlod-terrain` | **[Built](./cdlod-terrain/meta.ts).** Distance-based quadtree selection and smooth vertex morphing for height maps. | Strugar, [Continuous Distance-Dependent Level of Detail for Rendering Heightmaps](https://aggrobird.com/files/cdlod_latest.pdf), July 2010 revision | TS `selectCdlod`, `cdlodMorphCpu`; WGSL `cdlodMorph` | none | M | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `virtual-pipe-erosion` | Rain, rivers and erosion on a height map, simulated live on the GPU. **(source not opened)** | Mei, Decaudin, Hu, Fast Hydraulic Erosion Simulation and Visualization on GPU, Pacific Graphics 2007 (archive page blocked automated requests) | passes: water, flux, velocity, erosion, transport; TS `createVirtualPipeErosion` | none | M | clear |

### Vegetation

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `bezier-blade-grass` | Each blade is a quadratic on a height grid. Wind and gravity drive slope; a compute pass builds the curve, culls it and emits indirect draw arguments. | Jahrmann, Wimmer, [Responsive Real-Time Grass Rendering for General 3D Scenes](https://www.cg.tuwien.ac.at/research/publications/2017/JAHRMANN-2017-RRTG/JAHRMANN-2017-RRTG-draft.pdf), I3D 2017 | WGSL `bezierBladePoint`, `bezierBladeTangent`, `bezierBladeValidate` (above ground, middle point from the tip, length kept), `bezierBladeForces`, `bezierBladeShadingNormal`, `bezierBladeRootOcclusion`; passes: place, simulate, cull into indirect arguments; TS `createBezierBladeGrass(gpu, { maxBlades, surface })` | `pcg-hash`, `improved-perlin-noise` | L | unsure |
| `stochastic-density-lod` | Fewer instances with distance without popping: each instance gets a hashed threshold and is kept, faded or dropped by comparing it with the distance. | Santodomingo, Waskey, Dent (Microsoft), [US7158135B2](https://patents.google.com/patent/US20050156928A1/en), "Efficient scenery object rendering", priority 2002; the distance test of Jahrmann, Wimmer 2017 (above) | WGSL `stochasticDensityKeep(id, distance, near, far) -> f32` (0 dropped, 1 kept, fade between) | `pcg-hash` | S | clear |
| `tiled-blade-lod` | Grass over a whole terrain in square tiles around the camera; farther rings are twice as large with the same number of blades, and near tiles thin out at the seam. **(source not opened)** | Wohllaib, talk on procedural grass, GDC 2021 Advanced Graphics Summit, [GDC Vault](https://gdcvault.com/play/1027033/Advanced-Graphics-Summit-Procedural-Grass) (abstract read; the video was not watched) | TS tile ring selection; passes: per-tile blade generation into `bezier-blade-grass` buffers | `bezier-blade-grass`, `stochastic-density-lod` | M | clear |
| `length-preserving-wind-bend` | **[Built](./length-preserving-wind-bend/meta.ts).** Wind on any plant mesh in the vertex shader: a whole-plant bend along the wind that keeps each vertex's distance from the root, plus small leaf and edge flutter from summed triangle waves. | Sousa, Vegetation procedural animation and shading, [GPU Gems 3, chapter 16](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis), 2008 | WGSL `windBendMain(position, wind, bendScale) -> vec3f`, `windDetailFlutter(...)`, `windTriangleWave`, `windSmoothCurve` | `improved-perlin-noise` (an optional wind field) | S | clear |
| `thickness-translucency` | Light through thin leaves, blades, ears and wax from behind, from a local thickness value and four parameters (distortion, power, scale, ambient). | Barré-Brisebois, Bouchard, [Approximating Translucency for a Fast, Cheap and Convincing Subsurface Scattering Look](https://colinbarrebrisebois.com/wp-content/uploads/2022/06/gdc2011-approximatingtranslucency-1.pdf), GDC 2011 | WGSL `thicknessTranslucency(normal, toLight, toEye, thickness, params) -> f32`, struct `ThicknessTranslucencyParams` | none | S | clear |
| `concentric-shells` | **[Built](./concentric-shells/meta.ts).** Short grass, moss, lawn at a distance, and fur, as stacked semi-transparent shells offset along the normal and sampling a volume of strands. | Lengyel, Praun, Finkelstein, Hoppe, [Real-Time Fur over Arbitrary Surfaces](https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf), I3D 2001 | WGSL `shellOffset(position, normal, layer, count)`, `shellCoverage(...)`; passes: strand volume bake; TS `createConcentricShells(gpu, { layers })` | `pcg-hash` | M | clear |
| `crossed-quad-grass` | **[Built as card grass](./card-grass/meta.ts).** The cheapest grass: three crossed alpha-tested quads per clump, only the upper vertices moved by the wind. | Pelzer, [Rendering Countless Blades of Waving Grass](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-7-rendering-countless-blades-waving-grass), GPU Gems, 2004 | WGSL `crossedQuadVertex(...)`; TS clump mesh builder | `length-preserving-wind-bend` | S | clear |

Grass that parts around a player by moving blades along a ripple animation image is not cleared
([table](#not-to-be-proposed-again-without-new-evidence)); `bezier-blade-grass` uses wind only.

### Particles and simulation

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `stable-fluids` | A grid fluid (advection, pressure projection) that stays stable at any time step. Exists in example `fluid`. | Stam, [Stable Fluids](https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf), SIGGRAPH 1999 | passes: advect, divergence, Jacobi, project; TS `createStableFluids` | none | M | clear |
| `spatial-hash-grid` | Neighbour search for particles in a uniform grid, rebuilt every frame. | Teschner, Heidelberger, Müller, Pomeranets, Gross, [Optimized Spatial Hashing for Collision Detection of Deformable Objects](https://matthias-research.github.io/pages/publications/tetraederCollision.pdf), VMV 2003 | passes: count, scan, scatter; WGSL `spatialHashCell`, neighbour loop helpers; TS `createSpatialHashGrid` | `blelloch-scan` | M | clear |
| `boids` | Flocks, herds and schools from separation, alignment and cohesion. | Reynolds, [Flocks, Herds, and Schools: A Distributed Behavioral Model](https://www.red3d.com/cwr/papers/1987/boids.html), SIGGRAPH 1987 | WGSL `boidsSteer`; passes: step with current-position wall bands; TS `createBoids` | `spatial-hash-grid` | M | unsure |
| `sph-fluid` | **[Built](./sph-fluid/meta.ts).** Particle fluid with pressure and viscosity, without surface tension or position-based constraints. | Müller, Charypar, Gross, [Particle-Based Fluid Simulation for Interactive Applications](https://matthias-research.github.io/pages/publications/sca03.pdf), SCA 2003 | WGSL kernels `sphPoly6`, `sphSpikyGradient`, `sphViscosityLaplacian`; passes: density, forces, integrate with current-position wall bands; TS `createSphFluid` | `spatial-hash-grid` | L | unsure |
| `implicit-viscosity` | **[Built](./implicit-viscosity/meta.ts).** Optional backward Euler drag before SPH advection. | Weiler et al., [A Physically Consistent Implicit Viscosity Solver for SPH Fluids](https://dankoschier.github.io/resources/papers/WKBB18.pdf), 2018, equations 8–10 | TS `createImplicitViscosity`; matrix-free block Jacobi PCG | `sph-fluid`, `spatial-hash-grid` | L | clear |

Cloth and the position-based solvers are not cleared ([table](#not-to-be-proposed-again-without-new-evidence)).

### Geometry processing on the GPU

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `marching-cubes` | **[Built](./marching-cubes/meta.ts).** Extract triangles from a scalar grid and compact them for an indirect draw. | Lorensen, Cline, [Marching Cubes: A High Resolution 3D Surface Construction Algorithm](https://people.eecs.berkeley.edu/~jrs/meshpapers/LorensenCline.pdf), SIGGRAPH 1987, §4 | passes: classify, scan, emit; TS `createMarchingCubes` | `blelloch-scan` | M | clear |
| `surface-nets` | **[Built](./surface-nets/meta.ts).** Smooth a binary mask with one node per mixed cell, constrained to that cell. Threshold scalar fields first. | Gibson, [Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary Segmented Data](https://merl.com/publications/docs/TR99-24.pdf), MICCAI 1998, §3.1 | passes: classify, scan, vertices, relax, faces; TS `createSurfaceNets` | `blelloch-scan` | M | clear |

`depth-pyramid-culling` (utilities) and `dual-quaternion-skinning` (materials) also run on geometry.

### 2D and text

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `msdf-text` | Sharp text at any size from a multi-channel distance atlas made offline. | Chlumský, Shape Decomposition for Multi-Channel Distance Fields, Master's thesis, 2015, [generator and thesis](https://github.com/Chlumsky/msdfgen) | WGSL `msdfMedian`, `msdfCoverage(sample, screenPxRange)`; TS glyph layout from the atlas description | none | M | clear |
| `quadratic-glyph-coverage` | Text and vector shapes drawn straight from their quadratic outlines, with no atlas, exact at any zoom. | Lengyel, GPU-Centered Font Rendering Directly from Glyph Outlines, JCGT 6(2), 2017, [author's note](https://terathon.com/blog/decade-slug.html) | TS outline to curve and band buffers; WGSL `glyphCoverage(...)` | none | L | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `loop-blinn-curves` | Filled shapes with cubic and quadratic edges rendered by the fragment shader, resolution-independent. | Loop, Blinn, [Resolution Independent Curve Rendering using Programmable Graphics Hardware](https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf), SIGGRAPH 2005 | TS cubic classification and triangulation; WGSL `loopBlinnCoverage` | none | M | clear |

`jump-flood` and `radiance-cascades-2d` (global illumination) are also 2D primitives.

### Stylised rendering

Screened on 2026-12-13 for a stylised character renderer (cel shading, outlines, painterly
filters). The rows describe behaviour; none reproduces the look of a particular work.
All ten are built. The [first four](#stylised-rendering-what-to-build-first) predate this round.
The six additions below use the cited methods with these implementation choices:

- `warm-cool-tone-shading` follows §4.4 (warm toward the light), reversing the weights printed in Eq. 2.
- `suggestive-contours` uses the 2003 zero-crossing test with [Rusinkiewicz’s curvature fit](https://gfx.cs.princeton.edu/pubs/Rusinkiewicz_2004_ECA/curvpaper.pdf)
  and the [2004 derivative split](https://gfx.cs.princeton.edu/pubs/DeCarlo_2004_IRO/npar04sug.pdf), not temporal stroke tracking.
- `strand-anisotropic-highlights` uses Kajiya–Kay diffuse and Scheuermann’s shifted tangents.
  The half-vector approximation preserves the specular peak, not the original cone falloff.
- `anisotropic-kuwahara` implements §§3–4 in five passes, splitting the smoothing into two.
- `flow-xdog-lines` follows §§2.4–2.6 of the 2012 paper, using RGB and unit-range luminance
  instead of the Lab and L* scale in Appendix A.
- `tonal-art-map-hatching` scores strokes at the current level rather than across a pyramid,
  and stores six single-channel layers instead of two RGB textures.

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `banded-diffuse-ramp` | Diffuse light in a few flat bands with hard or slightly softened edges, from thresholds or a one-dimensional ramp, per pixel; a per-vertex or per-material offset moves the threshold so chosen areas fall into shadow sooner. | Lake, Marshall, Harris, Blackstein, [Stylized Rendering Techniques for Scalable Real-Time 3D Animation](http://www.markmark.net/npar/npar2000_lake_et_al.pdf), NPAR 2000; the threshold offset as described in Motomura, [art style talk](https://gdcvault.com/play/1022031), GDC 2015 (abstract read; the notes PDF's host refused the connection) | WGSL `bandedDiffuse(nDotL, bands, softness) -> f32`, `bandedDiffuseOffset(nDotL, offset)`, `bandedDiffuseRamp(coordinate, rampRow)` for a user's ramp row, struct `BandedDiffuseBands` (up to four thresholds and levels) | none | S | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `warm-cool-tone-shading` | **[Built](./warm-cool-tone-shading/meta.ts).** Shading that turns from a cool to a warm colour with the angle to the light instead of only darkening, so form reads in shadow and black lines stay visible. | Gooch, Gooch, Shirley, Cohen, [A Non-Photorealistic Lighting Model For Automatic Technical Illustration](https://users.cs.northwestern.edu/~ago820/SIG98/gooch98.pdf), SIGGRAPH 1998 | WGSL `warmCoolTone(nDotL, baseColor, params) -> vec3f`, struct `WarmCoolToneParams` (b, y, alpha, beta) | none | S | clear |
| `view-dependent-tone-ramp` | A two-dimensional tone ramp: the second coordinate comes from depth (detail fades with distance), from the angle to the eye (a rim of light on the silhouette, backlighting) or from a highlight term; and normals blended toward a simpler shape for broad, clean shadow shapes. | Barla, Thollot, Markosian, [X-Toon: An Extended Toon Shader](https://maverick.inria.fr/Publications/2006/BTM06a/x-toon.pdf), NPAR 2006 | WGSL `toneRampDetailDepth(z, near, far, r)`, `toneRampDetailOrientation(nDotV, r)`, `toneRampDetailHighlight(rDotV, s)`, `toneRampAbstractNormal(normal, abstractNormal, shapeDetail)` | `banded-diffuse-ramp` (the ramp row it extends) | S | clear |
| `depth-normal-edge-lines` | Lines on silhouettes, creases and borders, found in screen space from jumps in depth and normals, with width and thresholds per line type; needs no change to the mesh. | Nienhaus, Döllner, [Blueprint Rendering and "Sketchy Drawings"](https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-15-blueprint-rendering-and-sketchy), GPU Gems 2, 2005 (the authors' own description, read); original publications: Saito, Takahashi, Comprehensible Rendering of 3-D Shapes, SIGGRAPH 1990, and Decaudin, Cartoon-Looking Rendering of 3D-Scenes, INRIA report 2919, 1996, and Nienhaus, Döllner, Edge-Enhancement, WSCG 2003 (none of the three opened) | WGSL `edgeLinesDepth(depths, threshold)`, `edgeLinesNormal(normals, threshold)`, `edgeLinesCombine`; passes: one full-screen pass over the depth and normal targets; TS `createDepthNormalEdgeLines(gpu, { width })` | `octahedral-encoding` (optional, for the normal target) | M | clear |
| `suggestive-contours` | **[Built](./suggestive-contours/meta.ts).** Lines where a surface almost turns away from the eye (folds, the side of a nose), drawn from the mesh, beside the true contours. | DeCarlo, Finkelstein, Rusinkiewicz, Santella, [Suggestive Contours for Conveying Shape](https://gfx.cs.princeton.edu/pubs/DeCarlo_2003_SCF/DeCarlo2003.pdf), SIGGRAPH 2003, and the [project page](https://gfx.cs.princeton.edu/proj/sugcon/) | TS `meshCurvature(positions, indices)` (principal directions and curvatures, and the derivative of curvature, on the CPU); WGSL `suggestiveContourValue(normal, view, curvature) -> f32` per vertex, `suggestiveContourTest` (the derivative test) | none | M | clear |
| `stylised-highlight-shapes` | Specular highlights as flat shapes an artist moves, turns, stretches, splits and squares on the surface, animated by their parameters. | Anjyo, Hiramitsu, [Stylized Highlights for Cartoon Rendering and Animation](http://ivizlab.sfu.ca/arya/Papers/IEEE/C%20G%20&%20A/2003/July/Stylized%20Highlights%20for%20Cartoon%20Rendering.pdf), IEEE CG&A 23(4), 2003 | WGSL `highlightHalfVector(h, tangentFrame, params) -> vec3f` (translation, rotation, directional scale, split, square), `highlightMask(nDotH, size, softness) -> f32`, struct `HighlightShapeParams` | none | S | clear |
| `strand-anisotropic-highlights` | **[Built](./strand-anisotropic-highlights/meta.ts).** Highlights along strands (hair, fur, brushed or grooved surfaces): two lobes shifted toward the tip and the root by moving the tangent along the normal, with a shift texture to break them up. | Kajiya, Kay, [Rendering Fur with Three Dimensional Textures](https://www.cs.drexel.edu/~deb39/Classes/Papers/p271-kajiya.pdf), SIGGRAPH 1989; Scheuermann, [Practical Real-Time Hair Rendering and Shading](https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf), SIGGRAPH 2004 sketch | WGSL `strandShiftTangent(tangent, normal, shift)`, `strandSpecular(tangent, halfVector, exponent) -> f32`, `strandDiffuse(tangent, toLight)` | none | S | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `anisotropic-kuwahara` | **[Built](./anisotropic-kuwahara/meta.ts).** A painterly filter over a rendered image or a photograph: flat patches of colour that follow its edges and directions, keeping edges sharp. | Kyprianidis, Kang, Döllner, [Image and Video Abstraction by Anisotropic Kuwahara Filtering](https://www.kyprianidis.com/p/pg2009/), Pacific Graphics 2009 | passes: structure tensor, smoothing, orientation and anisotropy, filter; WGSL `structureTensor`, `structureTensorOrientation`, `kuwaharaSectorWeight`; TS `createAnisotropicKuwahara(gpu, { radius, sectors })` | none | M | clear |
| `flow-xdog-lines` | **[Built](./flow-xdog-lines/meta.ts).** Ink lines and two-tone drawings from an image: a difference of Gaussians across the edges, smoothed along the edge flow, with a soft threshold. | Winnemöller, Kyprianidis, Olsen, [XDoG: An eXtended difference-of-Gaussians compendium including advanced image stylization](https://users.cs.northwestern.edu/~sco590/winnemoeller-cag2012.pdf), Computers & Graphics 36(6), 2012; original flow-based form: Kang, Lee, Chui, Coherent Line Drawing, NPAR 2007 (the author host's certificate did not match, not opened) | passes: gradient DoG, flow smoothing, threshold; WGSL `xdogSharpen(g1, g2, p)`, `xdogThreshold(value, epsilon, phi)`; TS `createFlowXdogLines(gpu, { sigma, k, p })` | `anisotropic-kuwahara` (its structure tensor and orientation) | M | clear |
| `tonal-art-map-hatching` | **[Built](./tonal-art-map-hatching/meta.ts).** Pencil or ink hatching whose density follows the light, stable as the object moves and at every distance, from a set of nested stroke textures. | Praun, Hoppe, Webb, Finkelstein, [Real-Time Hatching](https://hhoppe.com/hatching.pdf), SIGGRAPH 2001 | TS `buildTonalArtMap({ tones, levels, strokes })` (nested strokes per tone and mip level); WGSL `tonalArtMapWeights(tone) -> array<f32, 6>`, `tonalArtMapBlend` | `pcg-hash` (stroke placement) | M | clear |

Not cleared: outlines by an inverted, enlarged hull (`inverted-hull-outline`,
[table](#not-to-be-proposed-again-without-new-evidence)). Not proposed: apparent ridges (Judd,
Durand, Adelson, SIGGRAPH 2007), whose view-dependent curvature over the mesh every frame has no clear
real-time form; a separate rim-light item (the rim is the orientation coordinate of
`view-dependent-tone-ramp`); and hard-edged shadows, which are a threshold applied to the term of
`pcss-shadows` before banding, not an item.

### Original primitives

Built from 2026-12-13 through 2026-12-15 for gallery examples that needed something no candidate gives
(see the cap paragraph at the top). They follow no paper: each `meta.ts` has `sources: []`, says how
the item works in `derivation` and `provenance`, and records its screening, from which the verdicts
below are taken.

| Slug | Gives | Source | Exports | Uses | Size | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `depth-footprint` | Four depth comparisons over one texel filtered together: compared first, then the bilinear coverage of the samples in front of a reference depth and the weighted sum of their depths, for soft edges and the mean depth of what passes. | original, no paper ([#648](https://github.com/vercel-labs/vgpu/pull/648), on `canary`) | WGSL `depthFootprint`, `depthFootprintGather`; TS CPU twin `depthFootprint` | none | S | clear |
| `filtered-stripe-mask` | A repeating stripe (light shafts, hatching, bands) averaged exactly over a pixel's footprint, including footprints wider than one repeat, so it fades to its duty cycle instead of aliasing. | original, no paper ([#639](https://github.com/vercel-labs/vgpu/pull/639)) | WGSL `stripeMaskPoint`, `stripeMaskCoverage`, `stripeMaskFootprint`, `stripeMaskFiltered`; TS CPU twins | none | S | clear |
| `shoreline-mask` | Wet banks, water coverage and foam coverage from signed water depth, filtered by the pixel footprint, without a simulation. | original, no paper ([#640](https://github.com/vercel-labs/vgpu/pull/640)) | WGSL `shorelineMask`, structs `ShorelineOptions`, `ShorelineMask`; TS `shorelineUniform`, `shorelineMaskCpu` | none | S | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `wetting-history` | A surface that stays wet after the liquid falls away: on a height grid, a receding film and a slower stain, each the highest past water height lowered at its own rate. | original, no paper ([#641](https://github.com/vercel-labs/vgpu/pull/641)) | WGSL `wettingHistoryStep`, `wettingHistoryCoverage`, `wettingHistoryPack`, `wettingHistoryUnpack`; passes: advance (one full-screen pass); TS `createWettingHistory` | none | M | clear |
| `stepped-gradient` | Colour ramps quantised to exact levels, and rectangular light bands with a sharp central plateau, with filtered variants for clean band edges. | original, no paper ([#644](https://github.com/vercel-labs/vgpu/pull/644)) | WGSL `steppedGradient`, `steppedGradientRamp`, `steppedGradientBox`, `steppedGradientFiltered`, `steppedGradientBoxFiltered`; TS CPU twins | none | S | clear |
| `block-cloud-layer` | Drifting banks of opaque, flat-shaded clouds built from stacked boxes: the closest face is traced and lit by a palette from the sun direction. | original, no paper ([#646](https://github.com/vercel-labs/vgpu/pull/646)) | WGSL `blockCloudLayerStart`, `blockCloudLayerStep`, `blockCloudLayerSample`, `blockCloudLayerLight`, structs `BlockCloudLayerBox`, `BlockCloudLayerState`; TS `blockCloudLayerCluster`, `blockCloudLayerPack`, CPU twins | `ray-primitive-intersections` | S | clear |
| `brushed-grain` | Straight or concentric marks for brushed metal, with slopes and roughness from one sample. | [original, no paper](./brushed-grain/meta.ts) | WGSL `brushedGrainLinear`, `brushedGrainCircular`, `brushedGrainFrequency`; TS CPU twins | `simplex-noise` | S | clear |

## The screening, candidate by candidate

**Implicit viscosity (2026-12-17).** Google Patents and Justia searches by title, authors,
RWTH Aachen, TU Darmstadt, SPH implicit viscosity and conjugate gradients found no covering patent.
[US8831916B2](https://patents.google.com/patent/US8831916) uses virtual particles per cell;
[US8803887](https://patents.justia.com/patent/8803887) models hair. Neither method is used.
Implement the equations independently; the author's manuscript has a noncommercial notice.
No article text, figures, code or data copied.

Columns: **Patents** (what was searched, what was found); **Copied material** (what an
implementation would copy, and its licence); **Names** (what the item must not be called).
"None found" means a search on Google Patents and Justia by the technique's title, authors and
assignee returned no patent on the technique itself; patents that only cite the paper are not listed.
An expiry is the "adjusted expiration" on the patent's Google Patents page.

| Slug | Patents | Copied material | Names | Verdict |
| --- | --- | --- | --- | --- |
| `pcg-hash` | None found (GPU hash functions for rendering, Jarzynski, Olano); US10417813B2 hashes object-space positions for stable sampling, a different use. | None (functions from the paper). | none | clear with attribution |
| `owen-scrambled-sobol` | [US10074212B2](https://patents.google.com/patent/US10074212B2/en) (NVIDIA, progressive light transport, scrambling an index). The pixel key acts on coordinate values; dimension bases are fixed across pixels. | Joe–Kuo direction numbers, BSD-style licence, [licence on the authors' page](https://web.maths.unsw.edu.au/~fkuo/sobol/): keep the notice with the table. | none | unsure |
| `oklab-color` | None found claiming it; patents found only use it as one colour space among many (US12020306B1, US11869408B2). | Conversion matrices: public domain or MIT, [author's statement](https://bottosson.github.io/posts/oklab/); used under MIT, notice in both installed files (2026-12-17). | none | clear with attribution |
| `blelloch-scan` | Searched single-pass scans: [US9928033B2](https://patents.google.com/patent/US9928033B2/en) (Nvidia, "single-pass parallel prefix scan with dynamic look back", active, expires 2034-12-05) covers decoupled look-back. The multi-pass work-efficient scan of 1990 is outside it. 2026-12-17, USPTO full text by claim wording: [US8417735B1](https://patents.google.com/patent/US8417735B1/en) (Nvidia, filed 2007-12-12), US7877573B1 and US7725518B1 (Nvidia, filed 2007-08-08) describe parallel prefix sums on graphics processors; the report this item implements predates them by 17 years. | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)); multi-pass only, never the single-pass look-back |
| `octahedral-encoding` | No patent on the plain octahedral mapping found. Variants are patented: wrapped octahedral normal-map compression (US20250104327A1, 2023) and prediction of octahedral normals in mesh coding (Qualcomm, 2025); EP1527418A1 (2002) is past twenty years. Implement the plain mapping only. | None. | none | clear |
| `bitonic-sort` | GPU radix sort searched instead: [US7624107B1](https://patents.google.com/patent/US7624107B1/en) (Nvidia, active to 2028-07-03). Batcher’s network uses no radix counting, prefix scan or scatter. 2026-12-17, USPTO full text by claim wording: [US12541366B2](https://patents.google.com/patent/US12541366B2/en) (Imagination Technologies, filed 2023-12-09) describes sorting pairs with CPU vector instructions; the item runs the 1968 network on the graphics processor. | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `sh-irradiance` | None found (Ramamoorthi, Hanrahan). Microsoft's precomputed radiance transfer patent US7262770B2 cites the paper; it covers transfer, not irradiance, and was filed in 2002. | None. | none | clear |
| `depth-pyramid-culling` | US5579455A (Apple; Greene, Kass, Miller), expired 2013-11-26; Greene's US6480205B1 expired 2018; Nvidia US6894689B1 expired 2018 (search results). | None. | none | clear |
| `improved-perlin-noise` | Not searched separately; the 1985 and 2002 noise is published. Perlin's simplex noise patent is below. | Permutation table from the paper. | none | clear |
| `simplex-noise` | [US6867776B2](https://patents.google.com/patent/US6867776B2/en) (Perlin, later Nokia then WSOU), expired 2022-01-08. | None. | none | clear |
| `cellular-noise` | Not searched separately. | None. | none | clear |
| `curl-noise` | None found (Bridson, curl noise, divergence-free noise). | None. | none | clear |
| `histogram-preserving-tiling` | None found (Heitz, Neyret, Unity, histogram-preserving blending, by-example noise). | None. | none | clear |
| `aerial-perspective-volume` | None found (Hillaire, Epic, sky atmosphere lookup tables). | None; extracted from this repository's MIT example. | none | clear |
| `hosek-wilkie-sky` | None found claiming it. | Fitted coefficient datasets and reference code, 3-clause BSD, © 2012–2013 Hosek and Wilkie (licence in the source headers, seen through search; the project page states none). Keep the notice in the installed files. | none | clear with attribution |
| `bruneton-precomputed-scattering` | None found claiming it; WO2018227305A1 and CN109783862B use or extend the model. | Earth defaults, solar radius, ozone layer and table sizes follow the 2017 code, BSD-3 ([repository](https://github.com/ebruneton/precomputed_atmospheric_scattering)); notice in `bruneton.ts` and `bruneton.wgsl` (2026-12-17). | none | clear with attribution |
| `nishita-single-scatter` | Not searched separately (1993 publication); the 2026-12-15 check reused the roadmap screening. | None. | none | clear |
| `froxel-volumetric-fog` | None found (Wronski, Ubisoft, Hillaire, Electronic Arts, froxel, frustum-aligned volume). Older fog patents from 2000 are past twenty years. | None. | none | clear |
| `perlin-worley-cloud-noise` | None found (Schneider, Guerrilla, Sony, volumetric clouds). | None. | none | clear |
| `ray-primitive-intersections` | Not searched separately (1997 and 2005 algorithms). | None. | none | clear |
| `sah-bvh` | None found on binned SAH construction (Wald, Intel). GPU builders are patented: [US9396512B2](https://patents.google.com/patent/US9396512B2/en) (Nvidia, Karras, radix-tree build, active, expires 2033-10-06). This item builds on the CPU. | None. | none | clear (CPU binned build only) |
| `mis-path-tracer` | [US10074212B2](https://patents.google.com/patent/US10074212B2/en) (NVIDIA, progressive light transport, scrambling an index). The pixel key acts on coordinate values; dimension bases are fixed across pixels. | None. | none | unsure |
| `sdf-operators` | Not searched separately. | None; distance functions written from their maths, not copied from published shader code. | none | clear |
| `sphere-tracing` | Not searched separately (1996). | None. | none | clear |
| `sdf-soft-shadows` | None found on penumbra estimates from distance fields; the soft-shadow patents found work on shadow maps or polygons (US7817823B1, US20180268604A1). | None; the article states no code licence, so the item is written from its description. | none | clear |
| `depth-point-obscurance` | 2026-12-17. In the same area and listed active: [US9111393B2](https://patents.google.com/patent/US9111393B2/en) (Nvidia, to 2033-10-26; a hierarchical depth map and a level chosen by a base-two logarithm of a screen distance), [US8878849B2](https://patents.google.com/patent/US8878849B2/en) (Nvidia; horizon heights) and [US8698805B1](https://patents.google.com/patent/US8698805B1/en) (Disney; distances to the boundary of a sphere, integrated). The item reads every tap from the full-resolution image, finds no horizon and computes no distance to a volume. A keyword search also returned US20140098096A1 (abandoned) and US8390621B2 (per-vertex, not a depth-image method). | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `jump-flood` | None found (Rong, Tan, jump flooding). | None. | none | clear |
| `radiance-cascades-2d` | None found (Sannikov, radiance cascades). | None; the paper's repository is MIT, and the item is written from the paper. | none | clear |
| `pcss-shadows` | [US8462156B1](https://patents.google.com/patent/US8462156B1/en) (Nvidia, Fernando, PCSS), expired 2026-11-14 (term adjusted; all fees paid). | None. | none | clear |
| `moment-shadow-mapping` | None found (Peters, Klein, moment shadow mapping). Intel's US9761001B2 claims a two-moment map combined with opacity, not this. | None; the demo package states no licence, so nothing is copied from it. | none | clear |
| `variance-shadow-maps` | None found (Donnelly, Lauritzen). Intel's US9761001B2 claims variance maps combined with an opacity term: implement the opaque version of the paper only. | None. | none | clear |
| `parallel-split-shadow-maps` | None found (Zhang et al.). Later patents claim narrower variants (for example US11562531B1, a second, larger, lower-resolution map; Microsoft's US11270494 on culling per cascade): implement the paper's splits only. | None. | none | clear |
| `ggx-microfacet-brdf` | None found claiming GGX or height-correlated Smith visibility; Nvidia's denoising patents (US10776985B2) only name GGX as an example. | None. | none | clear |
| `ggx-vndf-sampling` | No matching claim found ([VNDF sampling, Heitz](./ggx-vndf-sampling/meta.ts)). WO2021188558A1 uses it as a step; US10580194B2 cites prior work. | None. | none | clear |
| `split-sum-ibl` | None found (Epic, prefiltered environment, BRDF table). | None. | none | clear |
| `multiscatter-energy-compensation` | Searched with `split-sum-ibl`; no patent on energy compensation turned up. | None; the albedo table is computed by the item. | none | clear |
| `charlie-sheen` | None found (Imageworks, Estevez, sheen BRDF). | The supplemental gives a fitted approximation of the sheen albedo; no licence stated, so the item computes its own table instead of copying the fit. | none | clear |
| `thin-film-iridescence` | None found (Belcour, Barla, thin-film microfacet BRDF). | None; the supplemental code archive states no licence, so the item is written from the paper. | none | clear |
| `cie-xyz-analytic-fit` | 2026-12-12, used by `thin-film-iridescence`: None found (Wyman, Sloan, Shirley, Nvidia, analytic or piecewise Gaussian fit of the CIE colour matching functions; two web searches, no Google Patents hit). The paper is from 2013, so a United States filing would have had to come by 2014; none turned up. | The fitted coefficients (Table 1, the multi-lobe fit of equation 4, and the simpler fits of equations 2 and 3) are in [the paper](https://jcgt.org/published/0002/02/01/paper.pdf), JCGT 2(2), 2013, © the authors under CC BY-ND 3.0 (licence on its last page). The same coefficients are in the journal's [supplemental repository](https://github.com/JournalOfComputerGraphicsTechniques/TEST-0002-02-01-Wyman-Sloan-Shirley), MIT, © 2013 JournalOfComputerGraphicsTechniques; the code archive on the paper's page states no licence. Copy the coefficients unchanged, cite the paper, and keep the MIT notice; a changed fit is refitted from the CIE tables, not edited. | none | clear with attribution |
| `ltc-area-lights` | None found (Heitz, Unity, linearly transformed cosines). | Fitted LTC tables and fitting code, BSD-style, © 2017 Heitz, Dupuy, Hill, Neubelt, with a request to cite the paper ([licence](https://github.com/selfshadow/ltc_code/blob/master/LICENSE), seen through search). Keep the notice and the citation, or refit. | none | clear with attribution |
| `parallax-occlusion-mapping` | None found (Tatarchuk, ATI, parallax occlusion mapping). | None. | none | clear |
| `dual-quaternion-skinning` | None found (Kavan). | None. | none | clear |
| `filmic-tone-curves` | None found on rational filmic curves. Dolby's US11025961 claims a display-mapping curve with a one-to-one middle and Hermite-spline toe and shoulder, a different form from these curves; not read in full. | None if written from the formulas. The neutral curve's sample shader is Apache-2.0 (Khronos repository, seen through search): copying it needs its notice. The filmic curve's post states no licence: write it from the formula. | Do not name the item after Khronos. | clear |
| `rational-film-curve-fit` | 2026-12-12, already in 13 gallery examples (`adaptive-quality`, `agent-radiance-cascades`, `atmosphere`, `black-hole`, `environment-map`, `fft-ocean-surface`, `glass-fractal`, `glass-sculpture`, `kinetic-sculpture`, `optimized-black-hole`, `radiance-cascades`, `raymarched-fractal`, `transmission`): `x(ax + b) / (x(cx + d) + e)` with a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14, clamped. Source: Narkowicz, [a fit of the Academy's reference rendering and output transforms](https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/), 2016-01-06, made by hand from reference images, not from the reference code. None found on the curve (one web search for the rational form); the other rational curves are under `filmic-tone-curves` above. | Five coefficients and a one-line function; the post says its code is "free to use under public domain CC0 or MIT license". No example cites the post: an item should. | Not named after the Academy's colour system (examples call it `aces`, `tonemap_aces`); whether that name is a registered mark was not established, and the fit is not that system's transform. | clear |
| `luma-edge-aa` | None found on FXAA itself (Lottes, Nvidia); Lottes's Nvidia patents cover sample patterns of MSAA. Nvidia's US11113790B2 claims a combination with ray tracing, not FXAA alone. 2026-12-17, USPTO full text by inventor: [US9710894B2](https://patents.google.com/patent/US9710894B2/en) (Nvidia, Lottes, filed 2013-06-04) describes adjusting a sampling pattern based on a filter; the white paper this item implements was published four years earlier. | None; written from the white paper. | Not named "FXAA": whether the name is a mark was not established. | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `subpixel-morphological-aa` | None found on SMAA or the original morphological AA. | Area and search textures (headers and DDS) and their generation scripts, MIT with no notice required in binaries ([repository](https://github.com/iryoku/smaa)). | none | clear with attribution |
| `reprojected-cloud-layer` | 2026-12-12: volumetric cloud reprojection, interleaved samples, camera rotation (Schneider, Vos, Guerrilla, Sony). Perfect World Beijing, Peng Tong, Zhou Taosheng, Wang Peng, Xu Dan, *Volume cloud rendering method and device, electronic equipment and storage medium*, [CN118037920A](https://patents.google.com/patent/CN118037920A/en#claims), priority 2020-07-29, pending (no granted expiry): claim 1 describes filling overlapping cloud pixels from the previous frame on camera rotation in a high-definition pipeline. Parent [CN111968214B](https://patents.google.com/patent/CN111968214B/en#claims), active to 2040-07-29 (anticipated), requires scene depth masking. Suzhou Snail, Lü Wenwei and Xu Chen, [CN109035383B](https://patents.google.com/patent/CN109035383B/en#claims), priority 2018-06-26, active to 2038-06-26 (anticipated), uses downsampled scene depth and exponential depth weighting. Scope of the pending claim unresolved. The three claims were read in their English machine translation on Google Patents: the pending claim 1 does not need scene depth (it reprojects the cloud pixels of the previous frame from the camera rotation; the depth map and opaque objects enter only in its claim 3), so a depth-free layer is not outside it, and whether "high-definition rendering pipeline" limits it to one engine's pipeline was not established. | None. | none | unsure |
| `adaptive-cloud-layer` | 2026-12-12, Google Patents and Justia: Schneider, Vos, Guerrilla, Sony, *Real-Time Volumetric Cloudscapes*; Levoy, UNC, volume ray casting; Bayer, spatial jitter. None found for plain bilinear enlargement, two fixed strides with rollback, base-only density before detail, fixed transmittance cutoff with distance-only light counts, or fixed pixel offsets. [US6674430B1](https://patents.google.com/patent/US6674430B1/en) hardware expired (2019 term); [US7242401B2](https://patents.google.com/patent/US7242401B2/en) octree expired 2025; [US6664961B2](https://patents.google.com/patent/US6664961B2/en) accelerator ceased (2021 term); [US8872826B2](https://patents.google.com/patent/US8872826B2/en) decoupled sampling fee-expired (2032 adjusted term). Yang, Bordoloi, Xie, Siemens, *Systems and methods of determining sampling rates for volume rendering*, [US8049752B2](https://patents.google.com/patent/US8049752B2/en) active to 2030-03-01, priority 2006-07-25: regional variation, regional and accumulated opacity and quality control not used. No scene depth or previous screen pixels. The cache is indexed by world direction, not overlapping camera frames: it refreshes the entire hemisphere on changed position, sun, weather or quantized wind, never projecting screen pixels as in [CN118037920A](https://patents.google.com/patent/CN118037920A/en#claims). | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `temporal-reprojection-aa` | None found from Epic or Karis. Nvidia patents claim refinements: variance clipping (US20180343436A1 / US10116916, whose text calls neighbourhood clamping prior art) and a "fast history" clamp (US11216916). Implement the min/max clamp of the 2014 talk only. | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `bokeh-gather-dof` | None found (Activision, Jimenez, bokeh gather; Electronic Arts circular separable depth of field). | None. | none | clear |
| `motion-blur-reconstruction` | None found (McGuire, tile max, neighbour max). | None. | none | clear |
| `edge-adaptive-upscale` | None found (AMD, Lottes, edge-adaptive spatial upsampling). The MIT licence grants no patent rights. | Shader source, MIT, © Advanced Micro Devices ([GPUOpen](https://gpuopen.com/fidelityfx-superresolution/)): keep the notice if ported. | "FSR" and "FidelityFX" are AMD trademarks with naming guidelines (GPUOpen page): not in the slug, title or exports. | clear with attribution |
| `tma-wave-spectrum` | None found naming the spectrum; US11010509B2 claims wave advection and diffusion between directions, not a spectrum. | None. | none | clear |
| `geometry-clipmaps` | [US7436405B2](https://patents.google.com/patent/US7436405B2/en) (Microsoft; Losasso, Hoppe), expired 2024-09-27. | None. | none | clear |
| `cdlod-terrain` | 2026-12-15: no matching claim found (title, CDLOD, [Strugar](https://patents.justia.com/inventor/filip-strugar), Intel, Nvidia, quadtree heightmap morphing). Active: Take-Two [US11978162B2](https://patents.google.com/patent/US11978162B2/en) (to 2042-11-03) uses precision masking and vertex deduplication; Cesium [US11232630B2](https://patents.google.com/patent/US11232630B2/en) (to 2041-04-14) covers local terrain updates and overlays. Neither is used here. Microsoft [US7436405B2](https://patents.google.com/patent/US7436405B2/en) (cached clipmaps) expired 2024-09-27; D&S [US7626591B2](https://patents.google.com/patent/US7626591B2/en) (texture clipmaps) expired for fees; Beijing Three High [CN106485776A](https://patents.google.com/patent/CN106485776A/en) (quadtree terrain) ceased. | None; no sample code or tables used. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `virtual-pipe-erosion` | None found; Nvidia's US8878856 (water as a height field with particles) is a different method. | None. | none | clear |
| `stable-fluids` | [US6266071B1](https://patents.google.com/patent/US6266071B1/en) (Silicon Graphics, later Autodesk; Stam, Brinsmead), expired 2018-11-20. | None. | none | clear |
| `spatial-hash-grid` | Not found for spatial hashing (Teschner). Use global atomic counters and `blelloch-scan`; per-workgroup radix histograms read on US7624107B1 (see `gpu-radix-sort`). | None. | none | clear (no per-workgroup radix passes) |
| `boids` | 2026-12-17, position-based dynamics: [US7616204B2](https://patents.google.com/patent/US7616204B2/en) (Nvidia), claim 1 updates an estimated position using multiple constraints. Each boid turns outward velocity components inward in fixed wall bands set by maxSpeed, dt and box size. It advances once using that velocity. | None. | none | unsure |
| `sph-fluid` | 2026-12-17, position-based dynamics: [US7616204B2](https://patents.google.com/patent/US7616204B2/en) (Nvidia), claim 1 updates an estimated position using multiple constraints. After either viscosity path, a support-based speed cap and current wall band determine the velocity, including restitution. The pass advances once using that velocity. | None. | none | unsure |
| `marching-cubes` | 2026-12-15: Lorensen and Cline, marching cubes case table. General Electric’s [US4710876A](https://patents.google.com/patent/US4710876A/en) is listed as expired (lifetime; anticipated expiry 2005-06-05). | None; `cases.ts` generates 256 cases from oriented faces and complements. | none | clear |
| `surface-nets` | 2026-12-15: Gibson / MERL, surface net smoothing of binary data. [US6084593A](https://patents.google.com/patent/US6084593A/en) is listed as expired (lifetime; filed 1998-05-14, anticipated expiry 2018-05-14). Binary masks only. | None. | none | clear |
| `msdf-text` | None found (Chlumský, multi-channel distance fields). | The generator is MIT ([repository](https://github.com/Chlumsky/msdfgen)); atlases are made offline with it, and its notice comes along only if its code is ported into the helpers. | none | clear |
| `quadratic-glyph-coverage` | US10373352 (Terathon; Lengyel): its author dedicated it to the public domain on 2026-03-17 by filing a terminal disclaimer (form SB/43), [author's note](https://terathon.com/blog/decade-slug.html). 2026-12-17: Google Patents listed the patent as active, with no disclaimer among its events; the dedication was not confirmed in patent office records. | Reference shaders MIT (same note): keep the notice if copied. | Not named after the author's commercial library. | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `loop-blinn-curves` | [US7564459B2](https://patents.google.com/patent/US7564459B2/en) (Microsoft; Loop, Blinn), expired 2026-03-25 (seen through search); the surface patent US7466314B2 expired in 2025. | None. | none | clear |
| `bezier-blade-grass` | 2026-12-17, position-based dynamics: [US7616204B2](https://patents.google.com/patent/US7616204B2/en) (Nvidia), claim 1 updates an estimated position using multiple constraints. The simulation advances a two-component slope, then constructs the control point and tip from an upward direction and a chord length. It stores no tip velocity. The earlier grass search also returned [US10839587B2](https://patents.google.com/patent/US10839587B2/en), interaction via a ripple image; the field here is procedural wind. | None if written from the paper. The authors' demo is BSD-3-Clause ([repository](https://github.com/klejah/ResponsiveGrassDemo)): keep its notice if any of its code (the length correction, for example) is ported. | none | unsure |
| `stochastic-density-lod` | [US7158135B2](https://patents.google.com/patent/US20050156928A1/en) (Microsoft; pseudo-random per-object LOD thresholds compared with a tile's distance, fading by opacity), expired 2022-07-23 (fee related). | None. | none | clear |
| `tiled-blade-lod` | None found (Wohllaib, Sucker Punch Productions, Sony Interactive Entertainment, procedural grass blades, tiles). Distance thinning by threshold is the expired US7158135B2 above. | None; the talk's slides were not read and nothing is copied from it. | Not named after the game the talk is about. | clear |
| `length-preserving-wind-bend` | None found (Sousa, Crytek, vegetation bending, wind). | None; the chapter's listings carry no licence, so the item is written from the formulas. | Not named after the game the chapter is about. | clear |
| `thickness-translucency` | None found on local-thickness translucency (Barré-Brisebois, Bouchard, Electronic Arts, inverted-normal ambient occlusion as thickness). Barré-Brisebois's later patents (US10970913, US11620786) claim texture-space ray tracing of translucent objects, a different method. | None; the thickness is baked by the user or computed by the item. | none | clear |
| `concentric-shells` | [US6940508B2](https://patents.google.com/patent/US6940508B2/en) (Microsoft; Lengyel, concentric shells claimed), expired 2021-09-12, and its continuation [US7233337B2](https://patents.google.com/patent/US7233337B2/en), expired 2021-06-21. Intel's WO2016045016A1 (shell maps sampled from bent strands for avatars) was found and its status not checked: implement the paper's shells only. | None. | none | clear (the 2001 shells only) |
| `crossed-quad-grass` | Not searched separately (2002 effect, 2004 publication). | None; the chapter's listings are © Nvidia with all rights reserved, so the item is written from the description. | none | clear |
| `banded-diffuse-ramp` | 2026-12-13. The paper's own method is patented and expired: Intel (Lake, Rosenzweig, Harris, Plumb, Marshall), [US7098925B1](https://patents.google.com/patent/US7098925B1/en), "Shading of images using texture" (texel chosen from N·L per vertex), priority 2000-03-10, expired (fees) 2018-08-29, and its divisional US6975328B2 (term counted from the same 2000 filing); Intel (Lake, Marshall, Blackstein), [US7190374B2](https://patents.google.com/patent/US7190374B2/en), splitting polygons along shading boundaries, expired (fees) 2019-03-13; Intel, [US6593924B1](https://patents.google.com/patent/US6593924B1/en), expired 2019-10-04. Earlier threshold cel shading: Softimage, later Autodesk (Arias), [US5966134A](https://patents.google.com/patent/US5966134A/en), expired 2016-06-28. Two lights and thresholds into three colours: Nintendo (Takizawa, Iwawaki), [US7446767B2](https://patents.google.com/patent/US20040116181A1/en), expired 2025-09-07. Active in China only: miHoYo, [CN107749077B](https://patents.google.com/patent/CN107749077B/en), priority 2017-11-08, active to 2037-11-08 (anticipated), no family outside China: a texture map that records offsets of both the diffuse and the highlight intensity, the shifted values then thresholded into light, dark and highlight regions. | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `warm-cool-tone-shading` | 2026-12-13: none found (Gooch, Shirley, Cohen, University of Utah, cool-to-warm, tone-based shading). Published 1998: a United States filing would have expired by 2019. | None. | none | clear |
| `view-dependent-tone-ramp` | 2026-12-13: none found (Barla, Thollot, Markosian, INRIA, two-dimensional toon texture, tone detail from depth or orientation); the only hit was Intel's expired US6975328B2 above. | None. | none | clear |
| `depth-normal-edge-lines` | 2026-12-13: Nintendo (Yasumoto), [US6747642B1](https://patents.google.com/patent/US6747642B1/en), cartoon outlines from depth differences between neighbouring pixels, priority 1999-01-29, expired 2019-12-21. Thomson's [EP2034436A1](https://patents.google.com/patent/EP2034436A1/en) (edges guided by a feature map) was deemed withdrawn in 2009. Mitsubishi Electric Research Laboratories' US7206449B2 finds depth edges in photographs from a multi-flash camera, a different input. None found on screen-space depth and normal edges from Chinese game companies (searched in Chinese). | None. | none | clear |
| `suggestive-contours` | 2026-12-13: none found (DeCarlo, Finkelstein, Rusinkiewicz, Santella, Rutgers, Princeton; apparent ridges, Judd, Durand, Adelson, MIT). Published 2003: a United States filing would have been due by 2004. | None; the authors' viewer `rtsc` is GPL ([project page](https://gfx.cs.princeton.edu/proj/sugcon/)), so the implementation uses the papers, not code or data from `rtsc` or `trimesh2`. | none | clear |
| `stylised-highlight-shapes` | 2026-12-13: none found (Anjyo, Hiramitsu, OLM Digital, highlight vector field; Anjyo's United States patents are from 1991 to 1995 and on other subjects). CN101477705A only cites the paper. A Japanese filing was not searched. | None; shader ports on code-sharing sites state no licence and are not used. | none | clear |
| `strand-anisotropic-highlights` | 2026-12-13: none found from ATI or AMD on the shifted tangent (Scheuermann). Microsoft's [US6940508B2](https://patents.google.com/patent/US6940508B2/en) shades hair from (T·L, T·H), expired 2021-09-12; Disney's US8674988B2 and US20130215139A1 claim offline, Marschner-based lobes. [Strand screening](https://github.com/vercel-labs/vgpu/pull/679) on 2026-12-16: Google Patents lists [CN106815883B](https://patents.google.com/patent/CN106815883B/en) as active in China, anticipated expiry 2036-12-07. Claims 1 and 6 require two-channel transparency and mesh segmentation. The proposed shading helpers perform neither. | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `anisotropic-kuwahara` | 2026-12-13: none found in the United States or Europe (Kyprianidis, Kang, Döllner, Hasso-Plattner-Institut, anisotropic or generalised Kuwahara). The Institute of Software's [CN102800063B](https://patents.google.com/patent/CN102800063B/en) (flow field from a structure tensor, then flow-based bilateral or Kuwahara filtering) lapsed for unpaid fees on 2025-07-04. | None. The authors' code (`gpuakf`, `polyakf`) is GPL-3.0 ([repository](https://github.com/jkyprian/gpuakf)): nothing is copied from it, the item is written from the paper. | none | clear |
| `flow-xdog-lines` | 2026-12-13: Adobe patents with Winnemöller as inventor use the extended DoG only as one step of drawing assistance ([US9495581B2](https://patents.google.com/patent/US20150221070A1/en), US9305382B2) and do not claim the filter. Thomson's EP2034436A1 (DoG along edge tangent flow) was deemed withdrawn in 2009; CN102800063B (above) has lapsed. CN111583286A and CN104820963A apply the flow-based DoG to medical images and woodcuts respectively; neither use is included in the filter. | None; the authors state no licence for code, and nothing is copied. | none | clear |
| `tonal-art-map-hatching` | 2026-12-13: none found (Praun, Hoppe, Webb, Finkelstein, Microsoft, tonal art maps, lapped textures); the Microsoft texture patents that cite the paper (US7161601B2, US7477794B2, US7400330B2) have lapsed. Published 2001: a United States filing would have expired by 2022. | None. | none | clear |
| `inverted-hull-outline` | 2026-12-13. Expired: Square, later Square Enix (Hasegawa, Imai), [US6988059B1](https://patents.google.com/patent/US6988059B1/en), a copy of the model with its faces reversed, enclosing the model, drawn in one colour, priority 1999-09-14, expired 2022-11-03; Namco (Nagase), [US6890261B2](https://patents.google.com/patent/US20030100366A1/en), outline width varying with the face shape near the outline, expired 2021-09-09. Active: Tencent (Zeng), [US9916676B2](https://patents.google.com/patent/US9916676B2/en), priority 2014-06-10, active to 2035-06-10 (anticipated), fees paid in 2025. Claim 1 combines (a) enlarging the model along each vertex normal by a stroke adjusting manner (dependent claim 2: thickness from the camera distance, or fixed), culling the outward faces and colouring it, with (b) a per-vertex N·L converted to a texture coordinate into a gradient map that covers the model. A hull alone does not have (b), but a stylised renderer built of a hull and a ramp has both. Tencent's [WO2019085838A1](https://patents.google.com/patent/WO2019085838A1/en) (priority 2017-11-03: a stroke strategy from vertex normals, a width coefficient changed with camera distance) has a Chinese priority application; its national phases were not found. | None. | none | unsure |
| `interior-mapping` | 2026-12-14. Bosch, [US10380790B2](https://patents.google.com/patent/US10380790B2/en) / [EP3238179B1](https://patents.google.com/patent/EP3238179B1/en), "Procedural window lighting effects", priority 2014-12-22, active to about 2035-12-22: claims a facade texture with a cutout layer, room and floor boundaries found from the window areas, and a window-lighting layer merged through the cutout. The item takes one opening from the caller and does none of these; the patent cites van Dongen 2008 as prior art. Sony, [US12293452B2](https://patents.google.com/patent/US12293452B2/en), "Room shaders for animated movies", priority 2018-12-05, active to about 2039-12-05: claims rooms copied and rescaled, rooms joined behind windows, and a parallax offset for reflections. The item traces one ray and an optional parallel plane. | None; no textures or code copied. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `depth-footprint` | 2026-12-13: none found (bilinear depth comparisons, the conditional first moment of a texture gather). It has no precision lookup, adaptive bias, history or variance estimate. | None. | none | clear |
| `filtered-stripe-mask` | 2026-12-13: none found on the box average of a periodic stripe with a variable duty; EP2854108B1 concerns fragment visibility and compositing. Antialiased procedural solid textures: [US6788304B1](https://patents.google.com/patent/US6788304B1/en) expired; no colour table is used. | None. | none | clear |
| `shoreline-mask` | 2026-12-17: [US8878856B1](https://patents.google.com/patent/US8878856B1/en#claims) (NVIDIA), claim 23 describes adding waves shorter than a height grid interval. The mask uses a single depth fade for foam colour. Earlier search: US8947430B1, particle surface reconstruction. | None. | none | unsure, built ([awaiting review](#built-items-awaiting-review)) |
| `wetting-history` | 2026-12-13: none found (wet surface maps, receding waterline, decaying height textures); US9240063B1 (fluid painting) and US8947430B1 (particle depth smoothing) are not used. | None. | none | clear |
| `stepped-gradient` | 2026-12-13: none found on the scalar operation (uniform quantisation of shading ramps, posterisation, rectangular light gradients); the image reconstruction of US7639872B1 is not used. | None. | none | clear |
| `block-cloud-layer` | 2026-12-13: none found for opaque slabs (box and voxel clouds, drifting sky layers); the textured multiple-scattering model of CN104143205A is not used. | None; the slab intersection comes from `ray-primitive-intersections`. | none | clear |
| `brushed-grain` | 2026-12-15: circular scratch shaders and directional textures. [US8854392B2](https://patents.google.com/patent/US8854392) weights texture planes by highlight direction; [US20130121608A1](https://patents.justia.com/patent/20130121608) uses stroke-driven maps and lighting. This samples one scalar field without either. | None. | none | clear |

## Not to be proposed again without new evidence

These candidates were screened and are not in the waves. Each one can come back if its patent
expires or a person with legal training clears it.

| Candidate | Verdict | Why |
| --- | --- | --- |
| `horizon-based-ao` | avoid | [US8878849B2](https://patents.google.com/patent/US8878849B2/en), Nvidia, "Horizon split ambient occlusion", active, expires 2032-02-02: horizon heights from the depth and normal buffer, combined with a normal occlusion term. |
| `ground-truth-ao` | unsure | No Activision or Jimenez patent found, but it is a horizon-based method, and whether the claims of US8878849B2 read on it was not established. |
| `scalable-ambient-obscurance` | avoid | [US9111393B2](https://patents.google.com/patent/US9111393B2/en), Nvidia (McGuire, Luebke, Mara), listed active, expires 2033-10-26, with family members in Germany, Taiwan and China: a hierarchical depth map whose level is chosen by a base-two logarithm of a screen distance, for ambient obscurance. The original row had not opened the source and its keyword search did not return this patent; a search by the paper's authors on 2026-12-17 did. The item was built in wave 6 and removed on 2026-12-17. Use `depth-point-obscurance`. |
| `volumetric-obscurance-ao` | avoid | [US8698805B1](https://patents.google.com/patent/US8698805B1/en), Disney (Sloan), active, expires 2032-12-19: a sphere around the pixel, depth distances integrated over it. |
| `radix-tree-bvh-build` | avoid | [US9396512B2](https://patents.google.com/patent/US9396512B2/en), Nvidia (Karras), active, expires 2033-10-06, with US9965821B2 and US9721320B2: Morton codes, sort, binary radix tree, bounds per node, in parallel. Use `sah-bvh` on the CPU. |
| `surface-nets` on scalar fields | unsure | The original proposal assumed the same scalar input as `marching-cubes`. [Gibson §3.1](https://merl.com/publications/docs/TR99-24.pdf) starts from binary labels and gives no scalar interpolation rule. The built binary version is clear; direct scalar interpolation needs its own source and screening. |
| `gpu-radix-sort` | avoid | [US7624107B1](https://patents.google.com/patent/US7624107B1/en), Nvidia (Le Grand), active, expires 2028-07-03: per thread-group counting of radix symbols, scan and scatter. Use `bitonic-sort` until then. |
| `decoupled-lookback-scan` | avoid | [US9928033B2](https://patents.google.com/patent/US9928033B2/en), Nvidia (Merrill), active, expires 2034-12-05: single-pass scan where each segment looks back at earlier aggregates. Use `blelloch-scan`. |
| `spatiotemporal-variance-filter` | avoid | [US10600167B2](https://patents.google.com/patent/US10600167B2/en), Nvidia (Schied et al.), priority 2017-01-18, granted 2020: temporal accumulation, variance estimate, à-trous wavelet guided by it. |
| `position-based-dynamics` | avoid | [US7616204B2](https://patents.google.com/patent/US7616204B2/en), Ageia then Nvidia (Müller, Heidelberger, Hennix), active, expires 2027-08-14: predicted positions corrected by constraints. Cloth by this method can wait until then. |
| `extended-position-based-dynamics` | avoid | [US11270041](https://patents.justia.com/patent/11270041), Nvidia (Macklin, Müller, Chentanez), filed 2018, granted 2022: regularised constraints with a total Lagrange multiplier. |
| `reservoir-resampling-lighting` | unsure | No patent naming Bitterli on the 2020 direct-lighting method found; Nvidia's [US11315310](https://patents.justia.com/patent/11315310) claims the extension to indirect light, and AMD's US11816781 a world-space variant. The scope around the base method was not established. |
| `probe-visibility-gi` | unsure | Nvidia's [US20210012562A1](https://patents.google.com/patent/US20210012562A1/en) (irradiance probes with depth moments) is listed as abandoned, but related Nvidia probe patents were granted; continuations were not checked. |
| `voxel-cone-tracing` | unsure | No patent on the 2011 method found, but several Nvidia voxel patents with the same author exist (US10008034B2, US20140267265A1); their claims were not read. |
| `light-propagation-volumes` | unsure | Crytek's US8542231B2 (indirect illumination, priority 2009) covers it; its current status was not checked. |
| `mls-mpm` | unsure | Code MIT, but Disney holds material point method patents (US10019827B2 for granular materials, US10210287B2, US10733336); which parts of an MLS-MPM solver they cover was not established. |
| `clustered-light-culling` | unsure | "Forward rendering pipeline with light culling", US10803655 (granted 2020): per-tile light lists in a forward pipeline. Clustered variants were not separated from it. |
| `hierarchical-screen-space-reflections` | unsure | Electronic Arts' US10796474 (Uludag, "rendering reflections", filed 2018) and related grants; whether the claims cover a depth-pyramid march alone was not established. |
| `variance-clipping-taa` | unsure | Nvidia's US20180343436A1 / US10116916 claims variance clipping in temporal AA; its status was not checked. `temporal-reprojection-aa` uses the min/max clamp instead. |
| `conservative-morphological-aa` | unsure | Intel's US20150093026A1 and US20190236758A1; status not checked. |
| `ripple-image-grass-interaction` | avoid | [US10839587B2](https://patents.google.com/patent/US10839587B2/en), Tencent, priority 2016-04-06, active, anticipated expiry 2037-04-06: an interaction area, a water-wave animation image generated for it, objects such as grass moved to the position of a ripple in that image. The claims were read only as summarised on the page. |
| `inverted-hull-outline` | unsure | Tencent's [US9916676B2](https://patents.google.com/patent/US9916676B2/en), active to 2035-06-10, claims a hull enlarged along the vertex normals together with a per-vertex N·L ramp texture. The hull alone lacks the ramp step, but the renderer it would serve has both; whether a per-pixel ramp is outside the claim, and the claim's validity against Raskar and Cohen (I3D 1999), need a person with legal training. Use `depth-normal-edge-lines` meanwhile. Earliest description found: Raskar, Cohen, [Image Precision Silhouette Edges](https://web.media.mit.edu/~raskar/UNC/NPR/sil-i3d99.pdf), I3D 1999 (back faces enlarged so the outline has constant width); what makes it hold up (normals smoothed across hard edges and stored in a vertex attribute, width painted per vertex) is described in the 2015 talk cited for `banded-diffuse-ramp`. |
| `prague-sky-model` | unsure | Code Apache-2.0, but the 2.2 GB dataset was first shared without a licence; a later re-upload marked Apache-2.0 could not be tied to the authors. |

## What a primitive must ship

Copy this section into every later brief.

1. **WGSL with no bindings.** One or more modules that declare no `@group`, `@binding`,
   `var<uniform>` or entry point, exporting functions and structs a user can import one by one and
   edit. Every name carries the item's prefix. Passes that need resources live in `passes/`.
2. **Step functions for the user's code.** WGSL has no function pointers. An item that needs the
   user's code inside its loop exports `<item>Start` and `<item>Step`, and the user's own loop calls
   their code between steps. Decided by the maintainer on 2026-12-13. With `sphere-tracing`
   ([#592](https://github.com/vercel-labs/vgpu/pull/592)) and the user's distance field `myScene`:

   ```wgsl
   let opt = SphereTraceOptions(0.0, 10.0, 0.0001, 0.0, 1.0, 128u);
   var s = sphereTraceStart(opt);
   while (!s.done) {
     s = sphereTraceStep(s, opt, myScene(o + s.t * d));
   }
   if (s.hit) { let p = o + s.t * d; }
   ```

   Not the convention: a function with a fixed name the user must define (the linker drops or
   renames functions defined in the entry shader today), and adapter modules that read the user's
   globals by name (they hide a naming contract and couple items). Ray tracing is still open: see
   [What is still open](#what-is-still-open).
3. **TypeScript helpers.** `create<Name>(gpu, options)` for items with passes (rules 2–6 of the
   [registry README](./README.md)), builders for uniform structs, and a CPU twin of each pure function
   when a test or a user can use it.
4. **README** in the registry's shape (40 lines at most).
5. **Tests against an independent reference**: a CPU reference written from the contract, compared
   on a real GPU, and a mutation table showing the tests fail on broken variants of the shader.
6. **A pre-rendered preview** (`render-thumbnail.ts`, committed card) and **a live page** that shows
   the item's raw output (the noise itself, the table itself, the shadow term alone), not only a
   finished scene.
7. **`meta.ts`** with `sources`, `derivation`, `licence`, `provenance`, and the screening below.
   An original primitive has `sources: []`; its `derivation` and `provenance` say it is original
   and how it works.
8. **Notices.** When copied material needs one, its notice goes in a header comment of every
   installed file that contains it, so it travels with an install.

Proposed field for `apps/docs/lib/item-meta.ts`, required on primitives:

```ts
/** The commercial-use screening of an item (see apps/docs/registry/ROADMAP.md). */
export interface ItemScreening {
  readonly verdict: 'clear' | 'clear with attribution' | 'unsure';
  /** The day the searches were run, YYYY-MM-DD. */
  readonly checked: string;
  /** Each search and what it found: "none found", or a number with its status and expiry. */
  readonly patents: readonly { readonly searched: string; readonly result: string; readonly url?: string }[];
  /** Tables, data or code copied into installed files, with their licence and notice. */
  readonly copied: readonly { readonly what: string; readonly licence: string; readonly url: string; readonly notice?: string }[];
  /** Names the item must not use (marks, product names). */
  readonly avoidNames?: readonly string[];
}
```

`pnpm registry:check` could then fail on a primitive without `screening`, and on a `clear with
attribution` item whose installed files lack the notice.

## Waves

Each wave has about ten primitives and the examples that show it best. Within a wave, every
primitive is its own folder, so lanes do not touch the same files once the shared lists are generated
([next section](#adding-ten-primitives-at-once-without-conflicts)). When one primitive of a wave uses
another of the same wave, the used one's exports are frozen at the start of the wave (names, types,
defaults) and both are built at once against that interface, as `sky-view-lut` and its scaffold were.

Examples that need a 3D model can have one modelled for them. Anything modelled must be original or
CC0, and its source is recorded in the example's `meta.ts`.

### Wave 1: foundations

| Slug | Source | Verdict | Built at once with |
| --- | --- | --- | --- |
| `pcg-hash` | Jarzynski, Olano 2020 | clear with attribution | all |
| `improved-perlin-noise` | Perlin 2002 | clear | all |
| `simplex-noise` | Perlin, US6867776B2 (expired) | clear | all |
| `curl-noise` | Bridson et al. 2007 | clear | all, against the frozen `perlinNoise3Gradient` |
| `owen-scrambled-sobol` | Burley 2020; Joe, Kuo 2008 | unsure | all |
| `oklab-color` | Ottosson 2020 | clear with attribution | all |
| `blelloch-scan` | Blelloch 1990 | unsure | all |
| `ggx-microfacet-brdf` | Walter et al. 2007 (from `microfacet-water`) | clear | all |
| `ggx-vndf-sampling` | Heitz 2018 | clear | all, against the frozen GGX roughness convention |
| `ray-primitive-intersections` | Möller, Trumbore 1997; Williams et al. 2005 | clear | all |

Ten lanes. Only two depend on another item of the wave, through one frozen signature each.

Examples:

- **Curl-noise smoke**: about a million particles advected by `curl-noise`, seeded by `pcg-hash`,
  coloured along `oklab-color` ramps, with dead particles compacted every frame by `blelloch-scan`,
  through `pyramid-bloom`. No model.
- **Material spheres, path traced**: rows of spheres (`ray-primitive-intersections`) from mirror to
  rough, shaded with `ggx-microfacet-brdf`, reflections sampled with `ggx-vndf-sampling` and
  `owen-scrambled-sobol`, converging live; a switch between random and Sobol numbers shows the noise
  difference. No model.
- **Noise atlas**: the raw output of `improved-perlin-noise` and `simplex-noise` side by side, in 2D
  slices and as a displaced sphere, with the gradient shown as a normal map. No model.

### Wave 2: lighting, materials and sky

| Slug | Source | Verdict | Built at once with |
| --- | --- | --- | --- |
| `sh-irradiance` | Ramamoorthi, Hanrahan 2001 | clear | all |
| `split-sum-ibl` | Karis 2013 | clear | all |
| `multiscatter-energy-compensation` | Kulla, Conty 2017 | clear | all, against the frozen `splitSumDfg` |
| `charlie-sheen` | Kulla, Conty 2017, sheen supplemental | clear | all |
| `thin-film-iridescence` | Belcour, Barla 2017 | clear | all |
| `ltc-area-lights` | Heitz et al. 2016 | clear with attribution | all |
| `filmic-tone-curves` | Reinhard et al. 2002; Hable 2010; PBR Neutral 2024 | clear | all |
| `hosek-wilkie-sky` | Hosek, Wilkie 2012, 2013 | clear with attribution | all |
| `aerial-perspective-volume` | Hillaire 2020 (from `atmosphere`) | clear | all |
| `froxel-volumetric-fog` | Wronski 2014; Hillaire 2015 | clear | all |

Ten lanes; one frozen signature (`splitSumDfg`). The sky items use `sky-view-lut` from `canary`.

Examples:

- **Studio turntable**: an original perfume bottle with a metal cap on a fabric cushion, modelled
  for this example (CC0). Softboxes with `ltc-area-lights`, an environment through
  `split-sum-ibl` and `sh-irradiance`, rough metal kept bright by `multiscatter-energy-compensation`,
  `thin-film-iridescence` on the glass, `charlie-sheen` on the cushion, a selector over
  `filmic-tone-curves`. Needs a model.
- **Golden-hour valley**: a `simplex-noise` terrain under a sky that switches between
  `hosek-wilkie-sky` and `sky-view-lut`, distant hills hazed by `aerial-perspective-volume`, light
  shafts through `froxel-volumetric-fog` in the valley, ambient light from `sh-irradiance` of the sky.
  No model.

### Wave 3: ray tracing, distance fields, 2D light and text

| Slug | Source | Verdict | Built at once with |
| --- | --- | --- | --- |
| `sah-bvh` | Wald 2007 | clear | all |
| `mis-path-tracer` | Veach 1997 | unsure | all, against the frozen `sahBvhClosestHit` |
| `temporal-reprojection-aa` | Karis 2014 | unsure | all |
| `sdf-operators` | Hart 1996 | clear | all |
| `sphere-tracing` | Hart 1996 | clear | all, with step functions (point 2 of [What a primitive must ship](#what-a-primitive-must-ship)) |
| `sdf-soft-shadows` | Quilez 2010 | clear | all |
| `jump-flood` | Rong, Tan 2006 | clear | all |
| `radiance-cascades-2d` | Sannikov 2023 | clear | all, against the frozen distance-field output |
| `msdf-text` | Chlumský 2015 | clear | all |
| `quadratic-glyph-coverage` | Lengyel 2017 | unsure | all |

Examples:

- **Path-traced still life**: an original sculpture and a few objects modelled for it (CC0),
  `sah-bvh` built on load, `mis-path-tracer` converging while still and `temporal-reprojection-aa`
  holding the image while the camera moves. Needs a model.
- **Glowing type**: a page of text drawn by `quadratic-glyph-coverage` (with `msdf-text` for
  comparison); the letters emit light into `radiance-cascades-2d` over a `jump-flood` distance field,
  and the pointer paints occluders that cast soft shadows. No model.
- **Distance-field garden**: shapes from `sdf-operators` blended smoothly, `sphere-tracing` and
  `sdf-soft-shadows` under a sun. No model.

### Wave 4: shadows, anti-aliasing and depth of field

`pcss-shadows`, `moment-shadow-mapping`, `luma-edge-aa`, `subpixel-morphological-aa`,
`bokeh-gather-dof`, `edge-adaptive-upscale`, `loop-blinn-curves`, `dual-quaternion-skinning`,
`bruneton-precomputed-scattering`. Nine lanes with no dependency between them.

- **Night street**: original street props modelled for it (CC0), lamps with `pcss-shadows` and
  `moment-shadow-mapping` to compare, many small lights blurred by `bokeh-gather-dof`, an
  anti-aliasing switch (`luma-edge-aa`, `subpixel-morphological-aa`, `temporal-reprojection-aa`) and
  rendering at half resolution through `edge-adaptive-upscale`. Needs models.
- **A dancer**: an original rigged figure modelled for it (CC0) skinned by `dual-quaternion-skinning`
  under contact-hardening `pcss-shadows`. Needs a model and an animation.
- **Planet from orbit**: `bruneton-precomputed-scattering` around a planet, with a vector overlay
  drawn by `loop-blinn-curves`. No model.

### Wave 5: simulation, terrain, water and clouds

**Built (10/10).** `sph-fluid` and `marching-cubes` join `stable-fluids`, `spatial-hash-grid`,
`boids`, `geometry-clipmaps`, `cellular-noise`, `perlin-worley-cloud-noise`, `virtual-pipe-erosion`
and `tma-wave-spectrum`.

- **Eroded island**: `virtual-pipe-erosion` running on terrain drawn by `geometry-clipmaps`, an ocean
  from `fft-ocean` with `tma-wave-spectrum`, clouds shaped by `perlin-worley-cloud-noise` in
  `raymarched-cloud-layer`. No model.

### Wave 6: sorting, visibility, shading and geometry

**Built (12/12 folders).** `bitonic-sort`, `nishita-single-scatter`, `cdlod-terrain` and binary
`surface-nets` join `octahedral-encoding`, `depth-pyramid-culling`, `variance-shadow-maps`,
`parallel-split-shadow-maps`, `motion-blur-reconstruction`, `scalable-ambient-obscurance`,
`histogram-preserving-tiling` and `parallax-occlusion-mapping`. `scalable-ambient-obscurance` was removed
on 2026-12-17 ([table](#not-to-be-proposed-again-without-new-evidence)); `depth-point-obscurance` took its place.

- **City at dusk**: the buildings of `modular-city` culled by `depth-pyramid-culling`, lit with
  `parallel-split-shadow-maps` over `variance-shadow-maps`, grounded by `depth-point-obscurance`,
  with `motion-blur-reconstruction` on a moving camera. No model beyond the example's own.

### Vegetation: what to build first

Two primitives, built at once as soon as `pcg-hash` and `improved-perlin-noise` (wave 1) have frozen
exports. Neither depends on the other.

| Slug | Source | Verdict | Exports | Uses |
| --- | --- | --- | --- | --- |
| `bezier-blade-grass` | Jahrmann, Wimmer 2017 | unsure | WGSL blade curve, validation, forces, shading normal and root occlusion; passes place, simulate, cull; TS `createBezierBladeGrass` | `pcg-hash` (placement, per-blade variation), `improved-perlin-noise` (the wind field) |
| `thickness-translucency` | Barré-Brisebois, Bouchard 2011 | clear | WGSL `thicknessTranslucency`, `ThicknessTranslucencyParams` | none |

Why these two: `bezier-blade-grass` is the technique the brief asked about end to end (geometry,
placement, wind, culling, level of detail by distance), its source is open and fully read, and it
gives the registry its first compute-to-indirect-draw primitive. `thickness-translucency` is what
makes grass read as grass when the sun is behind it, costs a few lines of WGSL, and serves leaves,
ears and wax as well. `stochastic-density-lod` (S) can join them if the distance test of
`bezier-blade-grass` should be shared with other instanced items; `tiled-blade-lod` waits until its
talk has been watched.

Example:

- **Wind meadow**: rolling hills from `improved-perlin-noise` covered by about a million blades of
  `bezier-blade-grass`, a wind field from the same noise sweeping across in gusts, the low sun of
  `sky-view-lut` behind the grass lighting it through `thickness-translucency`, and a ball the pointer
  rolls through the field that the blades bend around. Panels show the raw blade curves, the culling
  counts per test and the translucency term alone. No model.

### Stylised rendering: what to build first

These four primitives are built. The order below is for assembling a stylised character renderer such as the octopus of
[#619](https://github.com/vercel-labs/vgpu/pull/619). None depends on a wave; the third extends the
first.

| Order | Slug | Source | Verdict | New or glue |
| --- | --- | --- | --- | --- |
| 1 | `banded-diffuse-ramp` | Lake et al. 2000 | clear | New (S). Hard shadows are glue: the term of `pcss-shadows` thresholded and multiplied into N·L before banding. |
| 2 | `depth-normal-edge-lines` | Saito, Takahashi 1990; Nienhaus, Döllner | clear | New (M): one full-screen pass over depth and normals; silhouettes and the creases of the suckers and folds, with no change to the mesh. |
| 3 | `view-dependent-tone-ramp` | Barla, Thollot, Markosian 2006 | clear | New (S): the rim of light on the silhouette and detail fading with depth, as a second ramp coordinate. Light through thin skin is glue: `thickness-translucency` banded by the same thresholds. |
| 4 | `stylised-highlight-shapes` | Anjyo, Hiramitsu 2003 | clear | New (S): wet highlights as flat shapes, replacing the specular lobe; `schlickFresnel` of `ggx-microfacet-brdf` can scale them toward grazing angles. |

Why these: the bands and the lines carry the style on their own; the tone ramp and the highlight
shapes give the wet, rounded body. The outlines are the screen-space kind because the inverted hull
is `unsure`. `warm-cool-tone-shading` is an alternative to the bands' shadow colour;
`anisotropic-kuwahara` and `flow-xdog-lines` (image filters) and `tonal-art-map-hatching` serve
painterly and drawn styles rather than this one.

Example:

- **Stylised octopus**: `undertow` with its GGX skin shading replaced by the four items, a
  panel switching between the bands alone, the line pass alone, the ramp's second coordinate and
  the highlight masks. No new model.

## Adding ten primitives at once without conflicts

Today a new primitive edits three shared files besides its own folder:

- `apps/docs/lib/registry-slugs.ts` (the slug list),
- `apps/docs/lib/primitive-pages.ts` (the page loader),
- `apps/docs/lib/catalogue.ts` (the `meta` import and map entry),

and sometimes `apps/docs/lib/catalogue.test.ts` and `itemCategories` in `apps/docs/lib/item-meta.ts`.
Ten lanes editing the same lines produce ten merge conflicts. Proposal (not implemented here):

1. **One generated index.** A script, `apps/docs/scripts/generate-registry-index.mjs`, reads every
   `apps/docs/registry/*/meta.ts` and writes `apps/docs/lib/registry-index.generated.ts`, sorted by
   slug: the slug lists by kind, the `meta` imports and map, and the page loaders written as literal
   `() => import('../registry/<slug>/page')` lines so the bundler still sees static imports.
   `registry-slugs.ts`, `primitive-pages.ts` and `catalogue.ts` re-export from it.
2. **Lanes never touch it.** A lane adds only its folder and its pictures under
   `apps/docs/public/registry/`. The wave's integration branch runs the generator once, after the
   lanes merge, in one commit.
3. **A freshness check.** `pnpm registry:index --check` fails when the committed file differs from a
   fresh run, the way the generated documentation is checked for drift. `registry:check` runs it.
4. **Tests from the index.** `catalogue.test.ts` iterates the generated lists instead of naming items.
   The few assertions about a particular item (`usedBy` of `sky-view-lut`) move to that item's test.
5. **Categories once, before wave 1.** The families above need categories that `itemCategories` does
   not have yet. Proposed additions: `utility`, `raytracing`, `lighting`, `shading`, `terrain`,
   `simulation`, `text`, `vegetation` (beside `water`, `sky`, `post`, `noise`, `geometry`, `input`).
6. **A scaffold.** `pnpm registry:new <slug> --category <c>` writes the folder with an empty
   `meta.ts` (including `screening`), README shape, test and thumbnail stubs, so lanes start alike.

## What is still open

- From the 2026-12-17 check: the items in [Built items awaiting review](#built-items-awaiting-review)
  need a person with legal training. The second search of 2026-12-17 (by inventor and by claim wording, USPTO full text) covered
  United States patents only, read independent claims only, and its results are recorded here just for
  the rows it changed; patents outside the United States were not searched. The 7 primitives that predate this roadmap have no screening in their `meta.ts`.
- All 22 wave 5 and 6 primitives are built. The one source mismatch is `surface-nets`:
  direct scalar interpolation stays `unsure` pending a source. Gibson supports the binary version.
- Of the 12 remaining source flags, only `tiled-blade-lod` is unbuilt. Open its source before
  the brief. For the other 11, reconcile the original citations with the implementation sources
  before reusing the rows (for example, `parallax-occlusion-mapping` uses Tatarchuk’s chapter
  rather than the unopened I3D paper). Move unsupported proposals to `unsure`.
- The five verdicts this screening is least sure of:
  1. `temporal-reprojection-aa`: temporal anti-aliasing is crowded with refinement patents; the
     min/max clamp is described as prior art by one of them, but no claim was read in full.
  2. `edge-adaptive-upscale`: MIT code grants no patent rights, and a single search found no AMD
     patent; a company that publishes code may still hold one.
  3. `pcss-shadows`: the patent expired on 2026-11-14 by Google's computed date, less than a month
     ago; the date was not checked against the patent office.
  4. `radiance-cascades-2d`: the search returned only unrelated results; the method is used in a
     commercial product by its author's employer, so a filing in another country is possible.
  5. `ltc-area-lights`: no patent found in one search, while the authors' employer at the time files
     rendering patents; the tables' licence is clear.
- Separate patent searches are still missing for `cellular-noise`, `improved-perlin-noise`
  and `nishita-single-scatter`. `bitonic-sort` records a radix-sort search only. Check older
  rows marked “not searched separately” individually; publication date alone is not clearance.
- Vegetation: grass patents from companies in China (where many game-rendering patents are filed)
  were searched only in English and only one was found (`ripple-image-grass-interaction`); a search in
  Chinese was not done. The claims of US10839587B2 were not read in full, so the ripple-image entry rests on the abstract. The built
  `bezier-blade-grass` uses no force map. The talk behind `tiled-blade-lod` was
  not watched, and the Boulanger, Pattanaik, Bouatouch density scheme (IEEE CG&A 2009) could not be
  opened (the archive blocked automated requests).
- Stylised rendering: `inverted-hull-outline` still waits on a reading of US9916676B2 (above).
  CN107749077B is active in China only; `banded-diffuse-ramp` stays outside it by not offsetting
  diffuse and highlight together from a texture map, and whether that is enough was not established.
  Japanese filings (where the cel-shading patents of the early 2000s were first filed) were not
  searched, nor the national phases of WO2019085838A1. Not opened: Saito and Takahashi 1990,
  Decaudin 1996, Nienhaus and Döllner 2003 (their own later chapter was read instead), Kang, Lee
  and Chui 2007 (the XDoG implementation uses Winnemöller et al. 2012), and the notes of the 2015 talk (only its abstract).
- Rows added later on 2026-12-12 (`reprojected-cloud-layer`, `adaptive-cloud-layer`,
  `cie-xyz-analytic-fit`, `rational-film-curve-fit`) are follow-ups, not candidates, and are not counted in the
  [summary](#summary). Open in them: whether the pending claim CN118037920A is limited to one
  engine's pipeline, and whether it is granted; whether the journal's MIT licence on the colour
  fit's repository binds the authors, who hold the paper's copyright (the coefficients are copied
  unchanged either way, as CC BY-ND allows); and whether the name of the Academy's colour system is
  a registered mark. Patent searches for the two fits were web searches only.
- Primitives built for examples (the [original primitives](#original-primitives) and
  `interior-mapping`): each screening is the one or two searches recorded in its `meta.ts`, not
  repeated for this roadmap. For `interior-mapping`, claim 1 of Bosch's EP A1 was read; the granted EP B1 and
  the United States claims may differ and should be read once.
- Not searched: jurisdictions other than the United States beyond what turned up incidentally, and
  claims in full (claims were read only as summarised on the patent pages).
- The WGSL convention for the user's code is decided: step functions (point 2 of
  [What a primitive must ship](#what-a-primitive-must-ship)). Still open is ray tracing (`sah-bvh`,
  `mis-path-tracer`), where the user's code is storage to read, not a function to call; a trial of
  `sah-bvh` in step form is under way and decides it.
