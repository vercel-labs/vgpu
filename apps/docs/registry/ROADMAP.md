# Registry roadmap: primitives and their sources

This is a plan for the next primitives of the registry: which techniques, from which sources, in
which order, and with which examples. Each candidate records its sources, the licence of anything an
implementation would copy, and names it must not use. No primitive is implemented here.

The registry holds at most 150 primitives (the maintainer raised the cap from 100 on 2026-12-13).
As of 2026-12-18, the registry has 93 primitives, leaving room for 57 (see [Built so far](#built-so-far)).
A primitive follows a paper where one exists. Where an example needs
something no candidate here gives, it builds an original primitive, with no paper: designed for
many projects, and shipping everything a paper-based primitive ships (see
[Primitives an example needs](./README.md#primitives-an-example-needs) in the registry README).
An original primitive copies no code without its licence and notice.

Every built primitive goes through the [final review](./README.md#final-review) after its
implementation and tests, before it is published.

## Contents

1. [Summary](#summary)
2. [How the candidates were chosen](#how-the-candidates-were-chosen)
3. [The candidates](#the-candidates), one table per family
4. [Scope and attribution, candidate by candidate](#scope-and-attribution-candidate-by-candidate)
5. [Not to be proposed again without new evidence](#not-to-be-proposed-again-without-new-evidence)
6. [What a primitive must ship](#what-a-primitive-must-ship)
7. [Waves](#waves)
8. [Adding ten primitives at once without conflicts](#adding-ten-primitives-at-once-without-conflicts)
9. [What is still open](#what-is-still-open)

## Summary

The original plan covered 99 candidates, beside the 7 primitives that predate this roadmap. 78 of
them were placed in the waves; the others are [not proposed](#not-to-be-proposed-again-without-new-evidence).

The initial research opened 61 of the 78 candidates’ sources. Five more were read
for waves 5 and 6: Batcher, Nishita et al., Strugar, Lorensen and Cline, and Gibson. The remaining
12 **(source not opened)** labels describe gaps in the original research, not a build queue.
For built items, see each `meta.ts` for the source and derivation actually used.

The candidates form six waves. Wave 1 is the foundations (hashing, noise, sampling, the GGX
terms, ray intersections); wave 2 is lighting, materials and the sky; wave 3 is ray tracing,
distance fields and 2D light with text. The vegetation family (grass) was added later the same
day; its first two primitives are [proposed apart from the waves](#vegetation-what-to-build-first),
since they need only `pcg-hash` and `improved-perlin-noise` from wave 1. The stylised-rendering family
(cel shading, outlines, painterly filters) was added on 2026-12-13; its first four primitives are
[proposed apart as well](#stylised-rendering-what-to-build-first).

### Built so far

Count one `*/meta.ts` with `kind: 'primitive'` per registry folder, excluding examples.
The additions since the 89-primitive [stylised rendering](#stylised-rendering) milestone are
[card grass](./card-grass/README.md) (`crossed-quad-grass`), [implicit viscosity](./implicit-viscosity/README.md),
[concentric shells](./concentric-shells/README.md) and [length-preserving wind bend](./length-preserving-wind-bend/README.md).

| Group | Before this round | Net change | On `canary` |
| --- | --- | --- | --- |
| Primitives that predate this roadmap | 7 | 0 | 7 |
| Roadmap candidates | 72 | 2 | 74 |
| Binary `surface-nets` (narrower than the original proposal) | 1 | 0 | 1 |
| Follow-up rows (`adaptive-cloud-layer`) | 1 | 0 | 1 |
| [Original primitives](#original-primitives) | 7 | 1 | 8 |
| Later primitives from a paper (`interior-mapping`, `implicit-viscosity`) | 1 | 1 | 2 |
| **Built** | **89** | **4** | **93 of 150** |

Two roadmap candidates remain unbuilt, both in [vegetation](#vegetation):
`stochastic-density-lod` and `tiled-blade-lod`.

On 2026-12-17 `scalable-ambient-obscurance` (a roadmap candidate) was removed and `depth-point-obscurance`
(an original primitive) added, which leaves the total unchanged.
The original scalar-field proposal for `surface-nets` has no source (Gibson starts from binary
labels); the binary implementation counts once.

### Attribution corrections

Built items are reviewed after implementation and tests, in the
[final review](./README.md#final-review) of the registry README; each `meta.ts` holds the item's
current sources and notices. A check on 2026-12-17 of what is on `canary` corrected the attribution
of four items:

- `ggx-vndf-sampling` carried a transliteration of a listing from a paper under CC BY-ND 3.0, a
  licence that does not allow adaptations; its sampler was rewritten from the paper's geometry.
- `pcg-hash` reproduces four published hashes; it now carries the MIT notices of the code their
  authors publish.
- `bruneton-precomputed-scattering` and `oklab-color` recorded the values they take and their
  licences but carried no notice in the installed files; they do now.

`scalable-ambient-obscurance` was removed on the same day and the original primitive
`depth-point-obscurance` replaced it in `city-at-dusk`, `courtyard` and `evening-gust`.

## How the candidates were chosen

- **Sources.** The link in each row is the paper's own page, the author's copy, the venue, or the
  authors' repository, and it was opened (the first page read) unless the row says **(source not
  opened)**.
- **Copied material.** An algorithm described in a paper may be implemented from the paper. Tables,
  fitted coefficients, lookup data and code that an implementation would copy carry their own licence,
  recorded in the row. Code published on blogs or shader-sharing sites without a licence is not copied:
  the primitive is written from the description.
- **Names.** Product names and marks of other companies are not used as an item's name; the slug is
  named after the technique.

## The candidates

Columns: **Slug** (proposed, named after the technique); **Gives** (what a user gets); **Source** (a
link that was opened, unless marked); **Exports** (WGSL, TypeScript, passes); **Uses** (other
primitives); **Size** (S, M, L). The scope limits, copied material and names of each candidate are
in [Scope and attribution](#scope-and-attribution-candidate-by-candidate).

"Exists in example `<slug>`" means the technique already runs in a gallery example of
`apps/docs/registry/examples/` and can be extracted from it, as `sky-view-lut` was from `atmosphere`.

The 7 primitives that predate this roadmap are not repeated: `fft-ocean`, `gerstner-waves`, `jacobian-foam`,
`microfacet-water`, `pyramid-bloom`, `raymarched-cloud-layer`, `sky-view-lut`.

### Utilities: hashing, sampling, colour, encodings, scans

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `pcg-hash` | Fast, well-distributed integer hashes and uniform floats for per-pixel and per-thread randomness; replaces the hash of `@vgpu/wgsl-std`. | Jarzynski, Olano, [Hash Functions for GPU Rendering](https://jcgt.org/published/0009/03/02/paper.pdf), JCGT 9(3), 2020 | WGSL `pcgHash(u32)`, `pcgHash3d(vec3u)`, `pcgHash4d(vec4u)`, `pcgHashToUnit(u32) -> f32`; TS CPU twins | none | S |
| `owen-scrambled-sobol` | Sobol points with fixed dimension groups and nested coordinate swaps. | Burley, [Practical Hash-based Owen Scrambling](https://jcgt.org/published/0009/04/01/paper.pdf), JCGT 9(4), 2020; Joe, Kuo, [Sobol direction numbers](https://web.maths.unsw.edu.au/~fkuo/sobol/), 2008 | WGSL `sobolOwen(index, dimension, seed) -> f32`, `sobolOwen2d`, `sobolOwen4d`, `sobolOwenGroup`; TS twins | `pcg-hash` | S |
| `oklab-color` | A perceptual colour space for gradients, palettes and colour grading without hue shifts. | Ottosson, [A perceptual color space for image processing](https://bottosson.github.io/posts/oklab/), 2020 | WGSL `oklabFromLinearSrgb`, `linearSrgbFromOklab`, `oklchFromOklab`, `oklabMix`; TS twins | none | S |
| `blelloch-scan` | Prefix sums and stream compaction over storage buffers: the building block of compaction, counting sorts and spatial grids. | Blelloch, [Prefix Sums and Their Applications](https://www.cs.cmu.edu/~guyb/papers/Ble93.pdf), CMU, 1990 | passes: reduce, scan, add; TS `createBlellochScan(gpu, { maxCount })` with `encode(frame, input, output)` | none | M |
| `octahedral-encoding` | Unit vectors in two numbers (normals in a G-buffer) and square maps of the sphere (probes). **(source not opened)** | Cigolle, Donow, Evangelakos, Mara, McGuire, Meyer, A Survey of Efficient Representations for Independent Unit Vectors, JCGT 3(2), 2014, `jcgt.org/published/0003/02/01/` (PDF over the download limit, page rendered empty) | WGSL `octEncode`, `octDecode`, `octWrap` | none | S |
| `bitonic-sort` | **[Built](./bitonic-sort/meta.ts).** Sort unsigned key/value pairs by key, then value, using a comparison network. | Batcher, [Sorting networks and their applications](https://www.cs.kent.edu/~batcher/sort.pdf), AFIPS 1968, p. 309 | passes: bitonic step; TS `createBitonicSort(gpu, { count })` | none | M |
| `sh-irradiance` | Diffuse light from an environment in nine numbers per colour, for ambient light and probes. | Ramamoorthi, Hanrahan, [An Efficient Representation for Irradiance Environment Maps](https://cseweb.ucsd.edu/~ravir/papers/envmap/envmap.pdf), SIGGRAPH 2001 | WGSL `shIrradiance(coefficients, normal)`, `shBasis9(direction)`, struct `ShL2`; passes: projection of a cube or equirectangular map; TS `createShProjection`, CPU `shProject` | none | M |
| `depth-pyramid-culling` | A max-depth pyramid and a compute pass that culls instances hidden behind what was drawn. **(source not opened)** | Greene, Kass, Miller, Hierarchical Z-Buffer Visibility, SIGGRAPH 1993 | WGSL `depthPyramidVisible(bounds, ...)`; passes: downsample, cull; TS `createDepthPyramid` | none | M |

### Noise and procedural patterns

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `improved-perlin-noise` | 2D and 3D gradient noise with analytic derivatives, and fractal sums of it; replaces the noise of `@vgpu/wgsl-std`. | Perlin, [Improving Noise](https://mrl.cs.nyu.edu/~perlin/paper445.pdf), SIGGRAPH 2002 | WGSL `perlinNoise2`, `perlinNoise3`, `perlinNoise3Gradient`, `perlinFbm3`; TS CPU twin | none | S |
| `simplex-noise` | 2D, 3D and 4D simplex noise (cheaper in 3D and 4D, no axis artefacts), with gradients. | Perlin, *Standard for perlin noise*, 2005; Gustavson, [Simplex noise demystified](https://github.com/stegu/perlin-noise/blob/master/simplexnoise.pdf), 2005 | WGSL `simplexNoise2`, `simplexNoise3`, `simplexNoise4`, `simplexNoise3Gradient`; TS CPU twin | none | S |
| `cellular-noise` | Distance-to-feature-point noise (F1, F2, edges) for cells, stones, cracks and cloud shapes. **(source not opened)** | Worley, A Cellular Texture Basis Function, SIGGRAPH 1996 (author host did not resolve) | WGSL `cellularNoise2`, `cellularNoise3` returning F1, F2 and the cell id; tiling variants | `pcg-hash` | S |
| `curl-noise` | Divergence-free velocity fields for smoke, dust and particles that swirl without sinks. Exists in example `atmosphere` (`curl-noise.wgsl`). | Bridson, Hourihan, Nordenstam, [Curl-Noise for Procedural Fluid Flow](https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf), SIGGRAPH 2007 | WGSL `curlNoise3(position, time) -> vec3f` | `improved-perlin-noise` | S |
| `histogram-preserving-tiling` | A texture repeated over a terrain or wall without visible tiling, keeping its contrast. **(source not opened)** | Heitz, Neyret, High-Performance By-Example Noise using a Histogram-Preserving Blending Operator, PACMCGIT 1(2), 2018 | WGSL `tilingSample(...)`; TS CPU pre-process (Gaussianised texture and inverse lookup) | `pcg-hash` | M |

### Sky and atmosphere

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `aerial-perspective-volume` | Haze and light scattered between the camera and distant objects, from the same atmosphere as the sky. Exists in example `atmosphere` (`aerial-lut.wgsl`). | Hillaire, A Scalable and Production Ready Sky and Atmosphere Rendering Technique, EGSR 2020, [author's list](https://sebh.github.io/publications/) | WGSL `aerialPerspectiveApply(color, uvw, ...)`; passes: 32 x 32 x 32 compute; TS `createAerialPerspective` | `sky-view-lut` | M |
| `hosek-wilkie-sky` | A cheap analytic clear sky fitted to measured simulations, with turbidity and ground albedo; a second sky model to compare with `sky-view-lut`. | Hosek, Wilkie, An Analytic Model for Full Spectral Sky-Dome Radiance, SIGGRAPH 2012, and Adding a Solar Radiance Function to the Hosek Skylight Model, CG&A 2013, [project page](https://cgg.mff.cuni.cz/projects/SkylightModelling/) | WGSL `hosekWilkieRadiance(state, theta, gamma)`, struct `HosekWilkieState`; TS `hosekWilkieState({ turbidity, albedo, sunElevation })` | none | M |
| `bruneton-precomputed-scattering` | Sky and planet seen from the ground up to orbit, from precomputed 4D scattering tables. | Bruneton, Neyret, Precomputed Atmospheric Scattering, EGSR 2008, [2017 implementation page](https://ebruneton.github.io/precomputed_atmospheric_scattering/) | WGSL lookups; passes: transmittance, scattering orders; TS `createPrecomputedScattering` | none | L |
| `nishita-single-scatter` | **[Built](./nishita-single-scatter/meta.ts).** Single scattering from orbit or inside the atmosphere, integrating both optical paths directly. | Nishita, Sirai, Tadamura, Nakamae, [Display of the Earth Taking into Account Atmospheric Scattering](http://nishitalab.org/user/nis/cdrom/sig93_nis.pdf), SIGGRAPH 1993, §4 | WGSL `nishitaSingleScatter(origin, direction, sun, ...)`; TS CPU twin | none | S |
| `froxel-volumetric-fog` | Height and volume fog with shafts from the sun and local lights, in a volume aligned with the camera. | Wronski, Volumetric Fog, SIGGRAPH 2014 Advances course, [course page](https://advances.realtimerendering.com/s2014/index.html); Hillaire, [Physically-based and Unified Volumetric Rendering](https://www.ea.com/frostbite/news/physically-based-unified-volumetric-rendering-in-frostbite), SIGGRAPH 2015 | passes: inject, integrate; WGSL `froxelFogApply`; TS `createFroxelFog` | `sky-view-lut`, `pcg-hash` | M |

### Clouds and volumetrics

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `perlin-worley-cloud-noise` | The tiling 3D noise volumes that shape and erode clouds (base shape and detail). Exists in example `atmosphere` (`cloud-shape-noise.wgsl`). **(depends on `cellular-noise`, whose source was not opened)** | Schneider, [The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn](https://www.guerrilla-games.com/read/the-real-time-volumetric-cloudscapes-of-horizon-zero-dawn), SIGGRAPH 2015 | passes: bake 128^3 and 32^3 volumes; WGSL `perlinWorley3`; TS `createCloudNoise` | `improved-perlin-noise`, `cellular-noise` | M |

`froxel-volumetric-fog` (above) and the existing `raymarched-cloud-layer` complete this family.

### Ray tracing and distance fields

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `ray-primitive-intersections` | Ray against triangle, box, sphere and plane, with distances and barycentrics. | Möller, Trumbore, [Fast, Minimum Storage Ray/Triangle Intersection](https://fileadmin.cs.lth.se/cs/Personal/Tomas_Akenine-Moller/pubs/raytri_tam.pdf), JGT 1997; Williams, Barrus, Morley, Shirley, [An Efficient and Robust Ray-Box Intersection Algorithm](https://people.csail.mit.edu/amy/papers/box-jgt.pdf), JGT 2005 | WGSL `rayTriangle`, `rayAabb`, `raySphere`, `rayPlane`, structs `Ray`, `RayHit`; TS CPU twins | none | S |
| `sah-bvh` | A bounding volume hierarchy built on the CPU with the binned surface area heuristic, and a WGSL traversal for closest and any hit. | Wald, [On fast Construction of SAH-based Bounding Volume Hierarchies](https://www.sci.utah.edu/~wald/Publications/2007/ParallelBVHBuild/fastbuild.pdf), IEEE RT 2007 | TS `buildSahBvh(positions, indices, { bins })` returning a flat node array; WGSL `sahBvhClosestHit`, `sahBvhAnyHit` | `ray-primitive-intersections` | L |
| `mis-path-tracer` | The core of a progressive path tracer: light and BSDF sampling combined by multiple importance sampling, Russian roulette, accumulation. | Veach, [Robust Monte Carlo Methods for Light Transport Simulation](https://graphics.stanford.edu/papers/veach_thesis/), Stanford, 1997 | WGSL `misPowerHeuristic`, `misPathTracerBounce`; passes: trace, accumulate; TS `createMisPathTracer` | `sah-bvh`, `ray-primitive-intersections`, `ggx-microfacet-brdf`, `ggx-vndf-sampling`, `owen-scrambled-sobol` | L |
| `sdf-operators` | Distance functions of primitives and their combinations (union, subtraction, smooth blends), and normals from a distance field. | Hart, [Sphere Tracing](https://graphics.stanford.edu/courses/cs348b-20-spring-content/uploads/hart.pdf), The Visual Computer, 1996 | WGSL `sdfSphere`, `sdfBox`, `sdfCapsule`, `sdfTorus`, `sdfUnion`, `sdfSmoothUnion`, `sdfSubtract`, `sdfNormal` | none | S |
| `sphere-tracing` | A robust ray march of a distance field with over-relaxation and hit refinement. Exists in examples `glass-sculpture`, `raymarched-fractal`, `clipping`. | Hart, [Sphere Tracing](https://graphics.stanford.edu/courses/cs348b-20-spring-content/uploads/hart.pdf), 1996 | WGSL `sphereTraceStart`, `sphereTraceStep` around the caller's own distance field (step functions, see [below](#what-a-primitive-must-ship)) | `sdf-operators` | S |
| `sdf-soft-shadows` | Soft shadows with a penumbra from a single ray through a distance field. | Quilez, [Soft shadows in raymarched SDFs](https://iquilezles.org/articles/rmshadows/), 2010, with a later refinement credited there | WGSL `sdfSoftShadow(...)` | `sdf-operators` | S |
| `interior-mapping` | A room behind a flat opening with no geometry: a sightline traced through one box-shaped cell gives the wall, floor or ceiling it reaches and coordinates on it, and a nearer plane parallel to the opening carries a foreground layer. Built for an example on 2026-12-14 ([#642](https://github.com/vercel-labs/vgpu/pull/642)). | van Dongen, [Interior Mapping](https://www.proun-game.com/Oogst3D/CODING/InteriorMapping/InteriorMapping.pdf), 2008 | WGSL `interiorMappingSlope`, `interiorMappingHit`, `interiorMappingLayer`, `interiorMappingSample`, structs `InteriorMappingHit`, `InteriorMappingLayer`; TS CPU twins | none | S |

### Ambient occlusion

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `depth-point-obscurance` | Screen-space ambient obscurance from twelve surface points around each pixel, read from one full-resolution depth image. Original, built 2026-12-17 in place of `scalable-ambient-obscurance`. | [original](./depth-point-obscurance/meta.ts); the quantity is the obscurance of Zhukov, Iones, Kronin, An Ambient Light Illumination Model, EGWR 1998 | WGSL `depthPointObscuranceEstimate`, `depthPointObscuranceTerm`, struct `DepthPointObscuranceSettings`; passes: estimate, filter; TS `createDepthPointObscurance` | none | M |

Horizon-based and volumetric screen-space AO are not proposed, and `scalable-ambient-obscurance` was built and then removed ([table](#not-to-be-proposed-again-without-new-evidence)).
Ray-traced AO comes from `mis-path-tracer` with one bounce and needs no item of its own.

### Global illumination

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `jump-flood` | Voronoi diagrams and distance fields of an image in log2(N) passes. Exists in examples `radiance-cascades`, `agent-radiance-cascades`, `particle-orbit`. | Rong, Tan, [Jump Flooding in GPU with Applications to Voronoi Diagram and Distance Transform](https://www.comp.nus.edu.sg/~tants/jfa/i3d06.pdf), I3D 2006 | passes: seed, step, distance; TS `createJumpFlood(gpu, { size })` | none | M |
| `radiance-cascades-2d` | Real-time 2D global illumination with soft shadows from any emitter and occluder. Exists in examples `radiance-cascades`, `agent-radiance-cascades`. | Sannikov, [Radiance Cascades: A Novel Approach to Calculating Global Illumination](https://github.com/Raikiri/RadianceCascadesPaper), draft 2023 | passes: cascades, merge, resolve; TS `createRadianceCascades2d` | `jump-flood` | M |

`sh-irradiance` (utilities) gives the probe encoding for static 3D global illumination.

### Shadows

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `pcss-shadows` | Percentage-closer filtering and soft shadows that harden near contact, from one shadow map. Shadow maps exist in example `marble-machine`. | Fernando, [Percentage-Closer Soft Shadows](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf), 2005 | WGSL `pcfShadow`, `pcssShadow`, Poisson disc constants | none | S |
| `moment-shadow-mapping` | Shadow maps that can be blurred and mipmapped (soft, no acne), from four depth moments. | Peters, Klein, [Moment Shadow Mapping](https://momentsingraphics.de/I3D2015.html), I3D 2015 | WGSL `momentShadowEncode`, `momentShadow`; passes: blur; TS `createMomentShadowMap` | none | M |
| `variance-shadow-maps` | The two-moment ancestor of the above: cheaper, with light bleeding. **(source not opened)** | Donnelly, Lauritzen, Variance Shadow Maps, I3D 2006 (author host did not resolve) | WGSL `varianceShadowEncode`, `varianceShadow` | none | S |
| `parallel-split-shadow-maps` | Cascaded shadow maps for large scenes: frustum splits, light matrices, cascade selection and blending. **(source not opened)** | Zhang, Sun, Xu, Lun, Parallel-Split Shadow Maps for Large-scale Virtual Environments, VRCIA 2006 | TS `parallelSplitShadowSplits(camera, light, count)`; WGSL `parallelSplitShadowSelect` | none | M |

### Surface shading and materials

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `ggx-microfacet-brdf` | The terms of a physically based BRDF: GGX distribution, height-correlated Smith visibility, Schlick Fresnel, Burley diffuse, anisotropy. Extracted from `microfacet-water`. | Walter, Marschner, Li, Torrance, [Microfacet Models for Refraction through Rough Surfaces](https://www.graphics.cornell.edu/~bjw/microfacetbsdf.pdf), EGSR 2007; Heitz 2014, Schlick 1994, Burley 2012 as cited in `microfacet-water/meta.ts` | WGSL `ggxDistribution`, `ggxVisibility`, `schlickFresnel`, `burleyDiffuse`, `ggxSpecular`; TS CPU twins | none | S |
| `ggx-vndf-sampling` | Importance sampling of the GGX visible normals, with its pdf, for path tracing and prefiltering. | Heitz, [Sampling the GGX Distribution of Visible Normals](https://jcgt.org/published/0007/04/01/paper.pdf), JCGT 7(4), 2018 | WGSL `ggxSampleVisibleNormal`, `ggxVisibleNormalPdf` | `ggx-microfacet-brdf` | S |
| `split-sum-ibl` | Image-based lighting: prefiltered specular mips of an environment and the BRDF table, for any roughness. | Karis, Real Shading in Unreal Engine 4, SIGGRAPH 2013 course, [course page](https://blog.selfshadow.com/publications/s2013-shading-course/) | passes: prefilter, BRDF table; WGSL `splitSumSpecular`, `splitSumDfg`; TS `createSplitSumIbl(gpu, { environment })` | `ggx-microfacet-brdf`, `ggx-vndf-sampling`, `owen-scrambled-sobol` | M |
| `multiscatter-energy-compensation` | Rough metals that keep their brightness: the energy single-scattering GGX loses, added back. | Kulla, Conty, Revisiting Physically Based Shading at Imageworks, SIGGRAPH 2017 course, [course page](https://blog.selfshadow.com/publications/s2017-shading-course/) | WGSL `multiscatterCompensation(dfg, f0)` | `split-sum-ibl` | S |
| `charlie-sheen` | A sheen lobe for cloth and velvet. | Sheen supplemental of Kulla, Conty, SIGGRAPH 2017 course, [course page](https://blog.selfshadow.com/publications/s2017-shading-course/) | WGSL `charlieSheenDistribution`, `charlieSheenVisibility`, `charlieSheenAlbedo` | none | S |
| `thin-film-iridescence` | Soap-bubble, oil and anodised-metal colours from a thin layer over the surface. | Belcour, Barla, [A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence](https://belcour.github.io/blog/research/publication/2017/05/01/brdf-thin-film.html), SIGGRAPH 2017 | WGSL `thinFilmFresnel(cosTheta, thickness, etaFilm, etaBase)` | `ggx-microfacet-brdf` | M |
| `ltc-area-lights` | Rectangle, polygon, line and disc lights on GGX surfaces, with correct highlights and no noise. | Heitz, Dupuy, Hill, Neubelt, Real-Time Polygonal-Light Shading with Linearly Transformed Cosines, SIGGRAPH 2016, [code and tables](https://github.com/selfshadow/ltc_code) | WGSL `ltcRectLight`, `ltcPolygonLight`, `ltcLineLight`, `ltcDiscLight`; TS table loader | `ggx-microfacet-brdf` | M |
| `parallax-occlusion-mapping` | Depth inside a flat surface from a height map, with self-occlusion. **(source not opened)** | Tatarchuk, Dynamic Parallax Occlusion Mapping with Approximate Soft Shadows, I3D 2006 | WGSL `parallaxOcclusionOffset`, `parallaxSelfShadow` | none | S |
| `dual-quaternion-skinning` | Skinned meshes whose joints do not collapse when twisted. | Kavan, Collins, Žára, O'Sullivan, [Skinning with Dual Quaternions](https://users.cs.utah.edu/~ladislav/kavan07skinning/kavan07skinning.html), I3D 2007 | WGSL `dualQuaternionBlend`, `dualQuaternionTransform`; TS joint matrix to dual quaternion | none | S |

### Post-processing

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `filmic-tone-curves` | Tone curves to choose from: extended Reinhard, a filmic curve, and a neutral curve that keeps product colours; replaces the tone map of `@vgpu/wgsl-std`. | Reinhard, Stark, Shirley, Ferwerda, [Photographic Tone Reproduction for Digital Images](https://www-old.cs.utah.edu/docs/techreports/2002/pdf/UUCS-02-001.pdf), 2002; Hable, [Filmic Tonemapping Operators](http://filmicworlds.com/blog/filmic-tonemapping-operators/), 2010; [PBR Neutral](https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral), 2024 | WGSL `reinhardExtended`, `hableFilmic`, `pbrNeutral`, `toneCurveInverse` where defined | none | S |
| `luma-edge-aa` | One-pass post-process anti-aliasing on luma edges. Exists in example `anti-aliasing`. | Lottes, [FXAA](https://developer.download.nvidia.com/assets/gamedev/files/sdk/11/FXAA_WhitePaper.pdf), white paper, 2009 | WGSL `lumaEdgeAa(...)`; passes: one full-screen pass; TS `createLumaEdgeAa` | none | S |
| `subpixel-morphological-aa` | Pattern-based edge anti-aliasing in three passes, sharper than the above. | Jimenez, Echevarria, Sousa, Gutierrez, SMAA: Enhanced Subpixel Morphological Antialiasing, Eurographics 2012, [code and textures](https://github.com/iryoku/smaa) | passes: edges, blend weights, blend; TS `createSubpixelMorphologicalAa` with its area and search textures | none | L |
| `temporal-reprojection-aa` | Temporal anti-aliasing: jittered frames reprojected and clamped to the neighbourhood; also the accumulator of progressive renders. | Karis, High-Quality Temporal Supersampling, SIGGRAPH 2014 Advances course, [course page](https://advances.realtimerendering.com/s2014/index.html) | passes: resolve; WGSL `temporalClampYCoCg`, jitter sequence; TS `createTemporalReprojectionAa` | none | M |
| `bokeh-gather-dof` | Depth of field with shaped bokeh, near and far fields kept apart. | Jimenez, Next Generation Post Processing in Call of Duty: Advanced Warfare, SIGGRAPH 2014 Advances course, [course page](https://advances.realtimerendering.com/s2014/index.html) | passes: circle of confusion, gather, composite; TS `createBokehGatherDof` | none | M |
| `motion-blur-reconstruction` | Per-pixel motion blur from velocities, with tile-max and neighbour-max tiles. **(source not opened)** | McGuire, Hennessy, Bukowski, Osman, A Reconstruction Filter for Plausible Motion Blur, I3D 2012 (project page rendered empty) | passes: tile max, neighbour max, gather; TS `createMotionBlurReconstruction` | none | M |
| `edge-adaptive-upscale` | Spatial upscaling from a lower render resolution with edge reconstruction, then contrast-adaptive sharpening. | AMD, [FSR 1](https://gpuopen.com/fidelityfx-superresolution/) (Edge-Adaptive Spatial Upsampling and Robust Contrast-Adaptive Sharpening), 2021 | passes: upsample, sharpen; TS `createEdgeAdaptiveUpscale` | none | M |

`pyramid-bloom` (on `canary`) completes this family.

### Water

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `tma-wave-spectrum` | An ocean spectrum with water depth, directional spreading and swell, as an alternative to the spectrum inside `fft-ocean`. **(source not opened)** | Horvath, Empirical Directional Wave Spectra for Computer Graphics, DigiPro 2015, doi 10.1145/2791261.2791267 (the venue page refused the request) | WGSL `tmaSpectrum(k, ...)`, `directionalSpreading`; TS spectrum parameters | `fft-ocean` | S |

The four water primitives on `canary` cover the rest of this family.

### Terrain

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `geometry-clipmaps` | Terrain to the horizon: nested grids centred on the camera, updated as it moves. | Losasso, Hoppe, [Geometry clipmaps: Terrain rendering using nested regular grids](https://hhoppe.com/proj/geomclipmap/), SIGGRAPH 2004 | TS `createGeometryClipmaps(gpu, { levels, size })`; WGSL `clipmapVertex`, `clipmapBlend` | none | M |
| `cdlod-terrain` | **[Built](./cdlod-terrain/meta.ts).** Distance-based quadtree selection and smooth vertex morphing for height maps. | Strugar, [Continuous Distance-Dependent Level of Detail for Rendering Heightmaps](https://aggrobird.com/files/cdlod_latest.pdf), July 2010 revision | TS `selectCdlod`, `cdlodMorphCpu`; WGSL `cdlodMorph` | none | M |
| `virtual-pipe-erosion` | Rain, rivers and erosion on a height map, simulated live on the GPU. **(source not opened)** | Mei, Decaudin, Hu, Fast Hydraulic Erosion Simulation and Visualization on GPU, Pacific Graphics 2007 (archive page blocked automated requests) | passes: water, flux, velocity, erosion, transport; TS `createVirtualPipeErosion` | none | M |

### Vegetation

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `bezier-blade-grass` | Each blade is a quadratic on a height grid. Wind and gravity drive slope; a compute pass builds the curve, culls it and emits indirect draw arguments. | Jahrmann, Wimmer, [Responsive Real-Time Grass Rendering for General 3D Scenes](https://www.cg.tuwien.ac.at/research/publications/2017/JAHRMANN-2017-RRTG/JAHRMANN-2017-RRTG-draft.pdf), I3D 2017 | WGSL `bezierBladePoint`, `bezierBladeTangent`, `bezierBladeValidate` (above ground, middle point from the tip, length kept), `bezierBladeForces`, `bezierBladeShadingNormal`, `bezierBladeRootOcclusion`; passes: place, simulate, cull into indirect arguments; TS `createBezierBladeGrass(gpu, { maxBlades, surface })` | `pcg-hash`, `improved-perlin-noise` | L |
| `stochastic-density-lod` | Fewer instances with distance without popping: each instance gets a hashed threshold and is kept, faded or dropped by comparing it with the distance. | The distance test of Jahrmann, Wimmer 2017 (above); a published source for the hashed per-instance threshold is still to be found ([open](#what-is-still-open)) | WGSL `stochasticDensityKeep(id, distance, near, far) -> f32` (0 dropped, 1 kept, fade between) | `pcg-hash` | S |
| `tiled-blade-lod` | Grass over a whole terrain in square tiles around the camera; farther rings are twice as large with the same number of blades, and near tiles thin out at the seam. **(source not opened)** | Wohllaib, talk on procedural grass, GDC 2021 Advanced Graphics Summit, [GDC Vault](https://gdcvault.com/play/1027033/Advanced-Graphics-Summit-Procedural-Grass) (abstract read; the video was not watched) | TS tile ring selection; passes: per-tile blade generation into `bezier-blade-grass` buffers | `bezier-blade-grass`, `stochastic-density-lod` | M |
| `length-preserving-wind-bend` | **[Built](./length-preserving-wind-bend/meta.ts).** Wind on any plant mesh in the vertex shader: a whole-plant bend along the wind that keeps each vertex's distance from the root, plus small leaf and edge flutter from summed triangle waves. | Sousa, Vegetation procedural animation and shading, [GPU Gems 3, chapter 16](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis), 2008 | WGSL `windBendMain(position, wind, bendScale) -> vec3f`, `windDetailFlutter(...)`, `windTriangleWave`, `windSmoothCurve` | `improved-perlin-noise` (an optional wind field) | S |
| `thickness-translucency` | Light through thin leaves, blades, ears and wax from behind, from a local thickness value and four parameters (distortion, power, scale, ambient). | Barré-Brisebois, Bouchard, [Approximating Translucency for a Fast, Cheap and Convincing Subsurface Scattering Look](https://colinbarrebrisebois.com/wp-content/uploads/2022/06/gdc2011-approximatingtranslucency-1.pdf), GDC 2011 | WGSL `thicknessTranslucency(normal, toLight, toEye, thickness, params) -> f32`, struct `ThicknessTranslucencyParams` | none | S |
| `concentric-shells` | **[Built](./concentric-shells/meta.ts).** Short grass, moss, lawn at a distance, and fur, as stacked semi-transparent shells offset along the normal and sampling a volume of strands. | Lengyel, Praun, Finkelstein, Hoppe, [Real-Time Fur over Arbitrary Surfaces](https://people.csail.mit.edu/ericchan/bib/pdf/p227-lengyel.pdf), I3D 2001 | WGSL `shellOffset(position, normal, layer, count)`, `shellCoverage(...)`; passes: strand volume bake; TS `createConcentricShells(gpu, { layers })` | `pcg-hash` | M |
| `crossed-quad-grass` | **[Built as card grass](./card-grass/meta.ts).** The cheapest grass: three crossed alpha-tested quads per clump, only the upper vertices moved by the wind. | Pelzer, [Rendering Countless Blades of Waving Grass](https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-7-rendering-countless-blades-waving-grass), GPU Gems, 2004 | WGSL `crossedQuadVertex(...)`; TS clump mesh builder | `length-preserving-wind-bend` | S |

Grass that parts around a player by moving blades along a ripple animation image is not proposed
([table](#not-to-be-proposed-again-without-new-evidence)); `bezier-blade-grass` uses wind only.

### Particles and simulation

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `stable-fluids` | A grid fluid (advection, pressure projection) that stays stable at any time step. Exists in example `fluid`. | Stam, [Stable Fluids](https://www.dgp.toronto.edu/public_user/stam/reality/Research/pdf/ns.pdf), SIGGRAPH 1999 | passes: advect, divergence, Jacobi, project; TS `createStableFluids` | none | M |
| `spatial-hash-grid` | Neighbour search for particles in a uniform grid, rebuilt every frame. | Teschner, Heidelberger, Müller, Pomeranets, Gross, [Optimized Spatial Hashing for Collision Detection of Deformable Objects](https://matthias-research.github.io/pages/publications/tetraederCollision.pdf), VMV 2003 | passes: count, scan, scatter; WGSL `spatialHashCell`, neighbour loop helpers; TS `createSpatialHashGrid` | `blelloch-scan` | M |
| `boids` | Flocks, herds and schools from separation, alignment and cohesion. | Reynolds, [Flocks, Herds, and Schools: A Distributed Behavioral Model](https://www.red3d.com/cwr/papers/1987/boids.html), SIGGRAPH 1987 | WGSL `boidsSteer`; passes: step with current-position wall bands; TS `createBoids` | `spatial-hash-grid` | M |
| `sph-fluid` | **[Built](./sph-fluid/meta.ts).** Particle fluid with pressure and viscosity, without surface tension or position-based constraints. | Müller, Charypar, Gross, [Particle-Based Fluid Simulation for Interactive Applications](https://matthias-research.github.io/pages/publications/sca03.pdf), SCA 2003 | WGSL kernels `sphPoly6`, `sphSpikyGradient`, `sphViscosityLaplacian`; passes: density, forces, integrate with current-position wall bands; TS `createSphFluid` | `spatial-hash-grid` | L |
| `implicit-viscosity` | **[Built](./implicit-viscosity/meta.ts).** Optional backward Euler drag before SPH advection. | Weiler et al., [A Physically Consistent Implicit Viscosity Solver for SPH Fluids](https://dankoschier.github.io/resources/papers/WKBB18.pdf), 2018, equations 8–10 | TS `createImplicitViscosity`; matrix-free block Jacobi PCG | `sph-fluid`, `spatial-hash-grid` | L |

Cloth and the position-based solvers are not proposed ([table](#not-to-be-proposed-again-without-new-evidence)).

### Geometry processing on the GPU

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `marching-cubes` | **[Built](./marching-cubes/meta.ts).** Extract triangles from a scalar grid and compact them for an indirect draw. | Lorensen, Cline, [Marching Cubes: A High Resolution 3D Surface Construction Algorithm](https://people.eecs.berkeley.edu/~jrs/meshpapers/LorensenCline.pdf), SIGGRAPH 1987, §4 | passes: classify, scan, emit; TS `createMarchingCubes` | `blelloch-scan` | M |
| `surface-nets` | **[Built](./surface-nets/meta.ts).** Smooth a binary mask with one node per mixed cell, constrained to that cell. Threshold scalar fields first. | Gibson, [Constrained Elastic Surface Nets: Generating Smooth Surfaces from Binary Segmented Data](https://merl.com/publications/docs/TR99-24.pdf), MICCAI 1998, §3.1 | passes: classify, scan, vertices, relax, faces; TS `createSurfaceNets` | `blelloch-scan` | M |

`depth-pyramid-culling` (utilities) and `dual-quaternion-skinning` (materials) also run on geometry.

### 2D and text

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `msdf-text` | Sharp text at any size from a multi-channel distance atlas made offline. | Chlumský, Shape Decomposition for Multi-Channel Distance Fields, Master's thesis, 2015, [generator and thesis](https://github.com/Chlumsky/msdfgen) | WGSL `msdfMedian`, `msdfCoverage(sample, screenPxRange)`; TS glyph layout from the atlas description | none | M |
| `quadratic-glyph-coverage` | Text and vector shapes drawn straight from their quadratic outlines, with no atlas, exact at any zoom. | Lengyel, GPU-Centered Font Rendering Directly from Glyph Outlines, JCGT 6(2), 2017, [author's note](https://terathon.com/blog/decade-slug.html) | TS outline to curve and band buffers; WGSL `glyphCoverage(...)` | none | L |
| `loop-blinn-curves` | Filled shapes with cubic and quadratic edges rendered by the fragment shader, resolution-independent. | Loop, Blinn, [Resolution Independent Curve Rendering using Programmable Graphics Hardware](https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf), SIGGRAPH 2005 | TS cubic classification and triangulation; WGSL `loopBlinnCoverage` | none | M |

`jump-flood` and `radiance-cascades-2d` (global illumination) are also 2D primitives.

### Stylised rendering

Added on 2026-12-13 for a stylised character renderer (cel shading, outlines, painterly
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

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `banded-diffuse-ramp` | Diffuse light in a few flat bands with hard or slightly softened edges, from thresholds or a one-dimensional ramp, per pixel; a per-vertex or per-material offset moves the threshold so chosen areas fall into shadow sooner. | Lake, Marshall, Harris, Blackstein, [Stylized Rendering Techniques for Scalable Real-Time 3D Animation](http://www.markmark.net/npar/npar2000_lake_et_al.pdf), NPAR 2000; the threshold offset as described in Motomura, [art style talk](https://gdcvault.com/play/1022031), GDC 2015 (abstract read; the notes PDF's host refused the connection) | WGSL `bandedDiffuse(nDotL, bands, softness) -> f32`, `bandedDiffuseOffset(nDotL, offset)`, `bandedDiffuseRamp(coordinate, rampRow)` for a user's ramp row, struct `BandedDiffuseBands` (up to four thresholds and levels) | none | S |
| `warm-cool-tone-shading` | **[Built](./warm-cool-tone-shading/meta.ts).** Shading that turns from a cool to a warm colour with the angle to the light instead of only darkening, so form reads in shadow and black lines stay visible. | Gooch, Gooch, Shirley, Cohen, [A Non-Photorealistic Lighting Model For Automatic Technical Illustration](https://users.cs.northwestern.edu/~ago820/SIG98/gooch98.pdf), SIGGRAPH 1998 | WGSL `warmCoolTone(nDotL, baseColor, params) -> vec3f`, struct `WarmCoolToneParams` (b, y, alpha, beta) | none | S |
| `view-dependent-tone-ramp` | A two-dimensional tone ramp: the second coordinate comes from depth (detail fades with distance), from the angle to the eye (a rim of light on the silhouette, backlighting) or from a highlight term; and normals blended toward a simpler shape for broad, clean shadow shapes. | Barla, Thollot, Markosian, [X-Toon: An Extended Toon Shader](https://maverick.inria.fr/Publications/2006/BTM06a/x-toon.pdf), NPAR 2006 | WGSL `toneRampDetailDepth(z, near, far, r)`, `toneRampDetailOrientation(nDotV, r)`, `toneRampDetailHighlight(rDotV, s)`, `toneRampAbstractNormal(normal, abstractNormal, shapeDetail)` | `banded-diffuse-ramp` (the ramp row it extends) | S |
| `depth-normal-edge-lines` | Lines on silhouettes, creases and borders, found in screen space from jumps in depth and normals, with width and thresholds per line type; needs no change to the mesh. | Nienhaus, Döllner, [Blueprint Rendering and "Sketchy Drawings"](https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-15-blueprint-rendering-and-sketchy), GPU Gems 2, 2005 (the authors' own description, read); original publications: Saito, Takahashi, Comprehensible Rendering of 3-D Shapes, SIGGRAPH 1990, and Decaudin, Cartoon-Looking Rendering of 3D-Scenes, INRIA report 2919, 1996, and Nienhaus, Döllner, Edge-Enhancement, WSCG 2003 (none of the three opened) | WGSL `edgeLinesDepth(depths, threshold)`, `edgeLinesNormal(normals, threshold)`, `edgeLinesCombine`; passes: one full-screen pass over the depth and normal targets; TS `createDepthNormalEdgeLines(gpu, { width })` | `octahedral-encoding` (optional, for the normal target) | M |
| `suggestive-contours` | **[Built](./suggestive-contours/meta.ts).** Lines where a surface almost turns away from the eye (folds, the side of a nose), drawn from the mesh, beside the true contours. | DeCarlo, Finkelstein, Rusinkiewicz, Santella, [Suggestive Contours for Conveying Shape](https://gfx.cs.princeton.edu/pubs/DeCarlo_2003_SCF/DeCarlo2003.pdf), SIGGRAPH 2003, and the [project page](https://gfx.cs.princeton.edu/proj/sugcon/) | TS `meshCurvature(positions, indices)` (principal directions and curvatures, and the derivative of curvature, on the CPU); WGSL `suggestiveContourValue(normal, view, curvature) -> f32` per vertex, `suggestiveContourTest` (the derivative test) | none | M |
| `stylised-highlight-shapes` | Specular highlights as flat shapes an artist moves, turns, stretches, splits and squares on the surface, animated by their parameters. | Anjyo, Hiramitsu, [Stylized Highlights for Cartoon Rendering and Animation](http://ivizlab.sfu.ca/arya/Papers/IEEE/C%20G%20&%20A/2003/July/Stylized%20Highlights%20for%20Cartoon%20Rendering.pdf), IEEE CG&A 23(4), 2003 | WGSL `highlightHalfVector(h, tangentFrame, params) -> vec3f` (translation, rotation, directional scale, split, square), `highlightMask(nDotH, size, softness) -> f32`, struct `HighlightShapeParams` | none | S |
| `strand-anisotropic-highlights` | **[Built](./strand-anisotropic-highlights/meta.ts).** Highlights along strands (hair, fur, brushed or grooved surfaces): two lobes shifted toward the tip and the root by moving the tangent along the normal, with a shift texture to break them up. | Kajiya, Kay, [Rendering Fur with Three Dimensional Textures](https://www.cs.drexel.edu/~deb39/Classes/Papers/p271-kajiya.pdf), SIGGRAPH 1989; Scheuermann, [Practical Real-Time Hair Rendering and Shading](https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf), SIGGRAPH 2004 sketch | WGSL `strandShiftTangent(tangent, normal, shift)`, `strandSpecular(tangent, halfVector, exponent) -> f32`, `strandDiffuse(tangent, toLight)` | none | S |
| `anisotropic-kuwahara` | **[Built](./anisotropic-kuwahara/meta.ts).** A painterly filter over a rendered image or a photograph: flat patches of colour that follow its edges and directions, keeping edges sharp. | Kyprianidis, Kang, Döllner, [Image and Video Abstraction by Anisotropic Kuwahara Filtering](https://www.kyprianidis.com/p/pg2009/), Pacific Graphics 2009 | passes: structure tensor, smoothing, orientation and anisotropy, filter; WGSL `structureTensor`, `structureTensorOrientation`, `kuwaharaSectorWeight`; TS `createAnisotropicKuwahara(gpu, { radius, sectors })` | none | M |
| `flow-xdog-lines` | **[Built](./flow-xdog-lines/meta.ts).** Ink lines and two-tone drawings from an image: a difference of Gaussians across the edges, smoothed along the edge flow, with a soft threshold. | Winnemöller, Kyprianidis, Olsen, [XDoG: An eXtended difference-of-Gaussians compendium including advanced image stylization](https://users.cs.northwestern.edu/~sco590/winnemoeller-cag2012.pdf), Computers & Graphics 36(6), 2012; original flow-based form: Kang, Lee, Chui, Coherent Line Drawing, NPAR 2007 (the author host's certificate did not match, not opened) | passes: gradient DoG, flow smoothing, threshold; WGSL `xdogSharpen(g1, g2, p)`, `xdogThreshold(value, epsilon, phi)`; TS `createFlowXdogLines(gpu, { sigma, k, p })` | `anisotropic-kuwahara` (its structure tensor and orientation) | M |
| `tonal-art-map-hatching` | **[Built](./tonal-art-map-hatching/meta.ts).** Pencil or ink hatching whose density follows the light, stable as the object moves and at every distance, from a set of nested stroke textures. | Praun, Hoppe, Webb, Finkelstein, [Real-Time Hatching](https://hhoppe.com/hatching.pdf), SIGGRAPH 2001 | TS `buildTonalArtMap({ tones, levels, strokes })` (nested strokes per tone and mip level); WGSL `tonalArtMapWeights(tone) -> array<f32, 6>`, `tonalArtMapBlend` | `pcg-hash` (stroke placement) | M |

Not proposed: outlines by an inverted, enlarged hull (`inverted-hull-outline`,
[table](#not-to-be-proposed-again-without-new-evidence)). Not proposed: apparent ridges (Judd,
Durand, Adelson, SIGGRAPH 2007), whose view-dependent curvature over the mesh every frame has no clear
real-time form; a separate rim-light item (the rim is the orientation coordinate of
`view-dependent-tone-ramp`); and hard-edged shadows, which are a threshold applied to the term of
`pcss-shadows` before banding, not an item.

### Original primitives

Built from 2026-12-13 through 2026-12-15 for gallery examples that needed something no candidate gives
(see the cap paragraph at the top). They follow no paper: each `meta.ts` has `sources: []` and says how
the item works in `derivation` and `provenance`.

| Slug | Gives | Source | Exports | Uses | Size |
| --- | --- | --- | --- | --- | --- |
| `depth-footprint` | Four depth comparisons over one texel filtered together: compared first, then the bilinear coverage of the samples in front of a reference depth and the weighted sum of their depths, for soft edges and the mean depth of what passes. | original, no paper ([#648](https://github.com/vercel-labs/vgpu/pull/648), on `canary`) | WGSL `depthFootprint`, `depthFootprintGather`; TS CPU twin `depthFootprint` | none | S |
| `filtered-stripe-mask` | A repeating stripe (light shafts, hatching, bands) averaged exactly over a pixel's footprint, including footprints wider than one repeat, so it fades to its duty cycle instead of aliasing. | original, no paper ([#639](https://github.com/vercel-labs/vgpu/pull/639)) | WGSL `stripeMaskPoint`, `stripeMaskCoverage`, `stripeMaskFootprint`, `stripeMaskFiltered`; TS CPU twins | none | S |
| `shoreline-mask` | Wet banks, water coverage and foam coverage from signed water depth, filtered by the pixel footprint, without a simulation. | original, no paper ([#640](https://github.com/vercel-labs/vgpu/pull/640)) | WGSL `shorelineMask`, structs `ShorelineOptions`, `ShorelineMask`; TS `shorelineUniform`, `shorelineMaskCpu` | none | S |
| `wetting-history` | A surface that stays wet after the liquid falls away: on a height grid, a receding film and a slower stain, each the highest past water height lowered at its own rate. | original, no paper ([#641](https://github.com/vercel-labs/vgpu/pull/641)) | WGSL `wettingHistoryStep`, `wettingHistoryCoverage`, `wettingHistoryPack`, `wettingHistoryUnpack`; passes: advance (one full-screen pass); TS `createWettingHistory` | none | M |
| `stepped-gradient` | Colour ramps quantised to exact levels, and rectangular light bands with a sharp central plateau, with filtered variants for clean band edges. | original, no paper ([#644](https://github.com/vercel-labs/vgpu/pull/644)) | WGSL `steppedGradient`, `steppedGradientRamp`, `steppedGradientBox`, `steppedGradientFiltered`, `steppedGradientBoxFiltered`; TS CPU twins | none | S |
| `block-cloud-layer` | Drifting banks of opaque, flat-shaded clouds built from stacked boxes: the closest face is traced and lit by a palette from the sun direction. | original, no paper ([#646](https://github.com/vercel-labs/vgpu/pull/646)) | WGSL `blockCloudLayerStart`, `blockCloudLayerStep`, `blockCloudLayerSample`, `blockCloudLayerLight`, structs `BlockCloudLayerBox`, `BlockCloudLayerState`; TS `blockCloudLayerCluster`, `blockCloudLayerPack`, CPU twins | `ray-primitive-intersections` | S |
| `brushed-grain` | Straight or concentric marks for brushed metal, with slopes and roughness from one sample. | [original, no paper](./brushed-grain/meta.ts) | WGSL `brushedGrainLinear`, `brushedGrainCircular`, `brushedGrainFrequency`; TS CPU twins | `simplex-noise` | S |

## Scope and attribution, candidate by candidate

Columns: **Scope** (what the item implements and what it leaves out); **Copied material** (what an
implementation would copy, and its licence); **Names** (what the item must not be called). Candidates
with nothing to record in any column are left out.

**Implicit viscosity (2026-12-17).** Implement the equations independently; the author's manuscript
has a noncommercial notice. No article text, figures, code or data copied.

| Slug | Scope | Copied material | Names |
| --- | --- | --- | --- |
| `pcg-hash` | GPU hash functions from the paper. | Four published hashes; the installed files carry the MIT notices of the code their authors publish (2026-12-17). | none |
| `owen-scrambled-sobol` | The pixel key acts on coordinate values; dimension bases are fixed across pixels. | Joe–Kuo direction numbers, BSD-style licence, [licence on the authors' page](https://web.maths.unsw.edu.au/~fkuo/sobol/): keep the notice with the table. | none |
| `oklab-color` | — | Conversion matrices: public domain or MIT, [author's statement](https://bottosson.github.io/posts/oklab/); used under MIT, notice in both installed files (2026-12-17). | none |
| `blelloch-scan` | The multi-pass work-efficient scan of 1990 only, never the single-pass scan with decoupled look-back. | None. | none |
| `octahedral-encoding` | The plain octahedral mapping only. | None. | none |
| `bitonic-sort` | Batcher's 1968 network on the GPU: no radix counting, prefix scan or scatter. | None. | none |
| `improved-perlin-noise` | — | Permutation table from the paper. | none |
| `aerial-perspective-volume` | — | None; extracted from this repository's MIT example. | none |
| `hosek-wilkie-sky` | — | Fitted coefficient datasets and reference code, 3-clause BSD, © 2012–2013 Hosek and Wilkie (licence in the source headers, seen through search; the project page states none). Keep the notice in the installed files. | none |
| `bruneton-precomputed-scattering` | — | Earth defaults, solar radius, ozone layer and table sizes follow the 2017 code, BSD-3 ([repository](https://github.com/ebruneton/precomputed_atmospheric_scattering)); notice in `bruneton.ts` and `bruneton.wgsl` (2026-12-17). | none |
| `sah-bvh` | Binned SAH build on the CPU only. | None. | none |
| `sdf-operators` | — | None; distance functions written from their maths, not copied from published shader code. | none |
| `sdf-soft-shadows` | — | None; the article states no code licence, so the item is written from its description. | none |
| `depth-point-obscurance` | Every tap is read from the full-resolution depth image; no depth hierarchy, horizon search or distance to a volume. | None. | none |
| `radiance-cascades-2d` | — | None; the paper's repository is MIT, and the item is written from the paper. | none |
| `moment-shadow-mapping` | — | None; the demo package states no licence, so nothing is copied from it. | none |
| `variance-shadow-maps` | The opaque version of the paper only, with no opacity term. | None. | none |
| `parallel-split-shadow-maps` | The paper's splits only. | None. | none |
| `ggx-vndf-sampling` | — | None; the sampler is written from the paper's geometry. An earlier transliteration of the paper's listing (CC BY-ND 3.0) was removed on 2026-12-17. | none |
| `multiscatter-energy-compensation` | — | None; the albedo table is computed by the item. | none |
| `charlie-sheen` | — | The supplemental gives a fitted approximation of the sheen albedo; no licence stated, so the item computes its own table instead of copying the fit. | none |
| `thin-film-iridescence` | — | None; the supplemental code archive states no licence, so the item is written from the paper. | none |
| `cie-xyz-analytic-fit` | Follow-up row of 2026-12-12, used by `thin-film-iridescence`: the analytic fit of the CIE colour matching functions by Wyman, Sloan, Shirley. | The fitted coefficients (Table 1, the multi-lobe fit of equation 4, and the simpler fits of equations 2 and 3) are in [the paper](https://jcgt.org/published/0002/02/01/paper.pdf), JCGT 2(2), 2013, © the authors under CC BY-ND 3.0 (licence on its last page). The same coefficients are in the journal's [supplemental repository](https://github.com/JournalOfComputerGraphicsTechniques/TEST-0002-02-01-Wyman-Sloan-Shirley), MIT, © 2013 JournalOfComputerGraphicsTechniques; the code archive on the paper's page states no licence. Copy the coefficients unchanged, cite the paper, and keep the MIT notice; a changed fit is refitted from the CIE tables, not edited. | none |
| `ltc-area-lights` | — | Fitted LTC tables and fitting code, BSD-style, © 2017 Heitz, Dupuy, Hill, Neubelt, with a request to cite the paper ([licence](https://github.com/selfshadow/ltc_code/blob/master/LICENSE), seen through search). Keep the notice and the citation, or refit. | none |
| `filmic-tone-curves` | — | None if written from the formulas. The neutral curve's sample shader is Apache-2.0 (Khronos repository, seen through search): copying it needs its notice. The filmic curve's post states no licence: write it from the formula. | Do not name the item after Khronos. |
| `rational-film-curve-fit` | Follow-up row of 2026-12-12, already in 13 gallery examples (`adaptive-quality`, `agent-radiance-cascades`, `atmosphere`, `black-hole`, `environment-map`, `fft-ocean-surface`, `glass-fractal`, `glass-sculpture`, `kinetic-sculpture`, `optimized-black-hole`, `radiance-cascades`, `raymarched-fractal`, `transmission`): `x(ax + b) / (x(cx + d) + e)` with a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14, clamped. Source: Narkowicz, [a fit of the Academy's reference rendering and output transforms](https://knarkowicz.wordpress.com/2016/01/06/aces-filmic-tone-mapping-curve/), 2016-01-06, made by hand from reference images, not from the reference code. | Five coefficients and a one-line function; the post says its code is "free to use under public domain CC0 or MIT license". No example cites the post: an item should. | Not named after the Academy's colour system (examples call it `aces`, `tonemap_aces`); the fit is not that system's transform. |
| `luma-edge-aa` | — | None; written from the white paper. | Not named "FXAA". |
| `subpixel-morphological-aa` | — | Area and search textures (headers and DDS) and their generation scripts, MIT with no notice required in binaries ([repository](https://github.com/iryoku/smaa)). | none |
| `adaptive-cloud-layer` | Follow-up row of 2026-12-12, built. Plain bilinear enlargement, two fixed strides with rollback, base-only density before detail, a fixed transmittance cutoff with distance-only light counts, and fixed pixel offsets. No scene depth or previous screen pixels: the cache is indexed by world direction, not by overlapping camera frames, and refreshes the entire hemisphere on a changed position, sun, weather or quantized wind. | None. | none |
| `temporal-reprojection-aa` | The min/max neighbourhood clamp of the 2014 talk only, with no variance clipping or separate fast-history clamp. | None. | none |
| `edge-adaptive-upscale` | — | Shader source, MIT, © Advanced Micro Devices ([GPUOpen](https://gpuopen.com/fidelityfx-superresolution/)): keep the notice if ported. | "FSR" and "FidelityFX" are AMD trademarks with naming guidelines (GPUOpen page): not in the slug, title or exports. |
| `cdlod-terrain` | — | None; no sample code or tables used. | none |
| `spatial-hash-grid` | Global atomic counters and `blelloch-scan`, with no per-workgroup radix histograms. | None. | none |
| `boids` | Each boid turns outward velocity components inward in fixed wall bands set by maxSpeed, dt and box size, then advances once using that velocity. | None. | none |
| `sph-fluid` | After either viscosity path, a support-based speed cap and the current wall band determine the velocity, including restitution; the pass advances once using that velocity. | None. | none |
| `marching-cubes` | — | None; `cases.ts` generates 256 cases from oriented faces and complements. | none |
| `surface-nets` | Binary masks only. | None. | none |
| `msdf-text` | — | The generator is MIT ([repository](https://github.com/Chlumsky/msdfgen)); atlases are made offline with it, and its notice comes along only if its code is ported into the helpers. | none |
| `quadratic-glyph-coverage` | — | Reference shaders MIT ([author's note](https://terathon.com/blog/decade-slug.html)): keep the notice if copied. | Not named after the author's commercial library. |
| `bezier-blade-grass` | The simulation advances a two-component slope, then constructs the control point and tip from an upward direction and a chord length; it stores no tip velocity. Wind comes from a procedural field, with no interaction image. | None if written from the paper. The authors' demo is BSD-3-Clause ([repository](https://github.com/klejah/ResponsiveGrassDemo)): keep its notice if any of its code (the length correction, for example) is ported. | none |
| `tiled-blade-lod` | — | None; the talk's slides were not read and nothing is copied from it. | Not named after the game the talk is about. |
| `length-preserving-wind-bend` | — | None; the chapter's listings carry no licence, so the item is written from the formulas. | Not named after the game the chapter is about. |
| `thickness-translucency` | — | None; the thickness is baked by the user or computed by the item. | none |
| `concentric-shells` | The 2001 shells with straight strands only. | None. | none |
| `crossed-quad-grass` | — | None; the chapter's listings are © Nvidia with all rights reserved, so the item is written from the description. | none |
| `suggestive-contours` | — | None; the authors' viewer `rtsc` is GPL ([project page](https://gfx.cs.princeton.edu/proj/sugcon/)), so the implementation uses the papers, not code or data from `rtsc` or `trimesh2`. | none |
| `stylised-highlight-shapes` | — | None; shader ports on code-sharing sites state no licence and are not used. | none |
| `anisotropic-kuwahara` | — | None. The authors' code (`gpuakf`, `polyakf`) is GPL-3.0 ([repository](https://github.com/jkyprian/gpuakf)): nothing is copied from it, the item is written from the paper. | none |
| `flow-xdog-lines` | — | None; the authors state no licence for code, and nothing is copied. | none |
| `interior-mapping` | One opening from the caller; one ray traced through one cell and an optional plane parallel to the opening. | None; no textures or code copied. | none |
| `depth-footprint` | No precision lookup, adaptive bias, history or variance estimate. | None. | none |
| `shoreline-mask` | A single depth fade for foam colour. | None. | none |
| `block-cloud-layer` | — | None; the slab intersection comes from `ray-primitive-intersections`. | none |
| `brushed-grain` | Samples one scalar field. | None. | none |

## Not to be proposed again without new evidence

These candidates were considered and are not in the waves. Proposing one needs a new brief.

| Candidate | Note |
| --- | --- |
| `horizon-based-ao` | Use `depth-point-obscurance`. |
| `ground-truth-ao` | A horizon-based method; use `depth-point-obscurance`. |
| `scalable-ambient-obscurance` | Built in wave 6 and removed on 2026-12-17. Use `depth-point-obscurance`. |
| `volumetric-obscurance-ao` | Use `depth-point-obscurance`. |
| `radix-tree-bvh-build` | Use `sah-bvh` on the CPU. |
| `surface-nets` on scalar fields | The original proposal assumed the same scalar input as `marching-cubes`. [Gibson §3.1](https://merl.com/publications/docs/TR99-24.pdf) starts from binary labels and gives no scalar interpolation rule. The built binary version stands; direct scalar interpolation needs its own source. |
| `gpu-radix-sort` | Use `bitonic-sort`. |
| `decoupled-lookback-scan` | Use `blelloch-scan`. |
| `spatiotemporal-variance-filter` | — |
| `position-based-dynamics` | Cloth by this method is not proposed. |
| `extended-position-based-dynamics` | — |
| `reservoir-resampling-lighting` | — |
| `probe-visibility-gi` | — |
| `voxel-cone-tracing` | — |
| `light-propagation-volumes` | — |
| `mls-mpm` | — |
| `clustered-light-culling` | — |
| `hierarchical-screen-space-reflections` | — |
| `variance-clipping-taa` | `temporal-reprojection-aa` uses the min/max clamp instead. |
| `conservative-morphological-aa` | — |
| `reprojected-cloud-layer` | Follow-up row of 2026-12-12 (volumetric cloud reprojection, interleaved samples, camera rotation; Schneider, Vos). `adaptive-cloud-layer` is built instead. |
| `ripple-image-grass-interaction` | `bezier-blade-grass` uses wind only. |
| `inverted-hull-outline` | Use `depth-normal-edge-lines`. Earliest description found: Raskar, Cohen, [Image Precision Silhouette Edges](https://web.media.mit.edu/~raskar/UNC/NPR/sil-i3d99.pdf), I3D 1999 (back faces enlarged so the outline has constant width); what makes it hold up (normals smoothed across hard edges and stored in a vertex attribute, width painted per vertex) is described in the 2015 talk cited for `banded-diffuse-ramp`. |
| `prague-sky-model` | Code Apache-2.0, but the 2.2 GB dataset was first shared without a licence; a later re-upload marked Apache-2.0 could not be tied to the authors. |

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
7. **`meta.ts`** with `sources`, `derivation`, `licence` and `provenance`: who the technique is
   credited to, how the item was derived from it, and the licence of anything it copies.
   An original primitive has `sources: []`; its `derivation` and `provenance` say it is original
   and how it works.
8. **Notices.** When copied material needs one, its notice goes in a header comment of every
   installed file that contains it, so it travels with an install.
9. **The final review.** After implementation and tests, before publication, the item goes through
   the [final review](./README.md#final-review) of the registry README.

## Waves

Each wave has about ten primitives and the examples that show it best. Within a wave, every
primitive is its own folder, so lanes do not touch the same files once the shared lists are generated
([next section](#adding-ten-primitives-at-once-without-conflicts)). When one primitive of a wave uses
another of the same wave, the used one's exports are frozen at the start of the wave (names, types,
defaults) and both are built at once against that interface, as `sky-view-lut` and its scaffold were.

Examples that need a 3D model can have one modelled for them. Anything modelled must be original or
CC0, and its source is recorded in the example's `meta.ts`.

### Wave 1: foundations

| Slug | Source | Built at once with |
| --- | --- | --- |
| `pcg-hash` | Jarzynski, Olano 2020 | all |
| `improved-perlin-noise` | Perlin 2002 | all |
| `simplex-noise` | Perlin 2005; Gustavson 2005 | all |
| `curl-noise` | Bridson et al. 2007 | all, against the frozen `perlinNoise3Gradient` |
| `owen-scrambled-sobol` | Burley 2020; Joe, Kuo 2008 | all |
| `oklab-color` | Ottosson 2020 | all |
| `blelloch-scan` | Blelloch 1990 | all |
| `ggx-microfacet-brdf` | Walter et al. 2007 (from `microfacet-water`) | all |
| `ggx-vndf-sampling` | Heitz 2018 | all, against the frozen GGX roughness convention |
| `ray-primitive-intersections` | Möller, Trumbore 1997; Williams et al. 2005 | all |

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

| Slug | Source | Built at once with |
| --- | --- | --- |
| `sh-irradiance` | Ramamoorthi, Hanrahan 2001 | all |
| `split-sum-ibl` | Karis 2013 | all |
| `multiscatter-energy-compensation` | Kulla, Conty 2017 | all, against the frozen `splitSumDfg` |
| `charlie-sheen` | Kulla, Conty 2017, sheen supplemental | all |
| `thin-film-iridescence` | Belcour, Barla 2017 | all |
| `ltc-area-lights` | Heitz et al. 2016 | all |
| `filmic-tone-curves` | Reinhard et al. 2002; Hable 2010; PBR Neutral 2024 | all |
| `hosek-wilkie-sky` | Hosek, Wilkie 2012, 2013 | all |
| `aerial-perspective-volume` | Hillaire 2020 (from `atmosphere`) | all |
| `froxel-volumetric-fog` | Wronski 2014; Hillaire 2015 | all |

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

| Slug | Source | Built at once with |
| --- | --- | --- |
| `sah-bvh` | Wald 2007 | all |
| `mis-path-tracer` | Veach 1997 | all, against the frozen `sahBvhClosestHit` |
| `temporal-reprojection-aa` | Karis 2014 | all |
| `sdf-operators` | Hart 1996 | all |
| `sphere-tracing` | Hart 1996 | all, with step functions (point 2 of [What a primitive must ship](#what-a-primitive-must-ship)) |
| `sdf-soft-shadows` | Quilez 2010 | all |
| `jump-flood` | Rong, Tan 2006 | all |
| `radiance-cascades-2d` | Sannikov 2023 | all, against the frozen distance-field output |
| `msdf-text` | Chlumský 2015 | all |
| `quadratic-glyph-coverage` | Lengyel 2017 | all |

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

| Slug | Source | Exports | Uses |
| --- | --- | --- | --- |
| `bezier-blade-grass` | Jahrmann, Wimmer 2017 | WGSL blade curve, validation, forces, shading normal and root occlusion; passes place, simulate, cull; TS `createBezierBladeGrass` | `pcg-hash` (placement, per-blade variation), `improved-perlin-noise` (the wind field) |
| `thickness-translucency` | Barré-Brisebois, Bouchard 2011 | WGSL `thicknessTranslucency`, `ThicknessTranslucencyParams` | none |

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

| Order | Slug | Source | New or glue |
| --- | --- | --- | --- |
| 1 | `banded-diffuse-ramp` | Lake et al. 2000 | New (S). Hard shadows are glue: the term of `pcss-shadows` thresholded and multiplied into N·L before banding. |
| 2 | `depth-normal-edge-lines` | Saito, Takahashi 1990; Nienhaus, Döllner | New (M): one full-screen pass over depth and normals; silhouettes and the creases of the suckers and folds, with no change to the mesh. |
| 3 | `view-dependent-tone-ramp` | Barla, Thollot, Markosian 2006 | New (S): the rim of light on the silhouette and detail fading with depth, as a second ramp coordinate. Light through thin skin is glue: `thickness-translucency` banded by the same thresholds. |
| 4 | `stylised-highlight-shapes` | Anjyo, Hiramitsu 2003 | New (S): wet highlights as flat shapes, replacing the specular lobe; `schlickFresnel` of `ggx-microfacet-brdf` can scale them toward grazing angles. |

Why these: the bands and the lines carry the style on their own; the tone ramp and the highlight
shapes give the wet, rounded body. The outlines are the screen-space kind; the inverted hull is
[not proposed](#not-to-be-proposed-again-without-new-evidence). `warm-cool-tone-shading` is an alternative to the bands' shadow colour;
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
   `meta.ts`, README shape, test and thumbnail stubs, so lanes start alike.

## What is still open

- Built items: each goes through the [final review](./README.md#final-review) after its
  implementation and tests, before publication.
- All 22 wave 5 and 6 primitives are built. The one source mismatch is `surface-nets`:
  direct scalar interpolation needs its own source. Gibson supports the binary version.
- Of the 12 remaining source flags, only `tiled-blade-lod` is unbuilt. Open its source before
  the brief. For the other 11, reconcile the original citations with the implementation sources
  before reusing the rows (for example, `parallax-occlusion-mapping` uses Tatarchuk’s chapter
  rather than the unopened I3D paper). Drop proposals no source supports.
- Vegetation: `stochastic-density-lod` needs a published source for its hashed per-instance
  threshold before its brief. The talk behind `tiled-blade-lod` was not watched, and the Boulanger,
  Pattanaik, Bouatouch density scheme (IEEE CG&A 2009) could not be opened (the archive blocked
  automated requests).
- Stylised rendering, not opened: Saito and Takahashi 1990, Decaudin 1996, Nienhaus and Döllner
  2003 (their own later chapter was read instead), Kang, Lee and Chui 2007 (the XDoG implementation
  uses Winnemöller et al. 2012), and the notes of the 2015 talk (only its abstract).
- Rows added later on 2026-12-12 (`reprojected-cloud-layer`, `adaptive-cloud-layer`,
  `cie-xyz-analytic-fit`, `rational-film-curve-fit`) are follow-ups, not candidates, and are not
  counted in the [summary](#summary). Open in them: whether the journal's MIT licence on the colour
  fit's repository binds the authors, who hold the paper's copyright (the coefficients are copied
  unchanged either way, as CC BY-ND allows).
- The WGSL convention for the user's code is decided: step functions (point 2 of
  [What a primitive must ship](#what-a-primitive-must-ship)). Still open is ray tracing (`sah-bvh`,
  `mis-path-tracer`), where the user's code is storage to read, not a function to call; a trial of
  `sah-bvh` in step form is under way and decides it.
