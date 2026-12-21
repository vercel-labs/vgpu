# Asset checks from past assets

Each section below was written after a problem in one past asset. Read a section when its
situation arises; none of them is needed for every asset. `asset-author` and `asset-critic` name
the moments in their own instructions.

Three phrases come from the tasks these checks were written in and are not defined in the
repository: "the checker", "at both levels" and "the whole overlap domain". They are kept as
written.

Terms: a bake stores lighting or surface detail in a texture. AO (ambient occlusion) is the soft
shadow where surfaces meet. A UV atlas is the layout that maps the model's surface onto a texture;
a chart is one connected piece of that layout. A texel is one pixel of a texture. A LOD (level of
detail) is a simplified version of a model for distant views.

## UV atlas before baking

Read before any bake.

Before baking, measure unique-UV atlas coverage, collapsed triangles, overlaps and padding at the
actual map resolution. Check the exported LOD as well: decimation or UV quantization can introduce
folds after the authoring mesh passed. Zero detected overlaps is not sufficient when an unwrap has
collapsed to zero area. Fix the layout before raytracing; moving islands after baking invalidates
the maps.

## Joints between parts

Read after changing walls or supports.

After changing walls or supports, inspect the assembled exterior joints across every newly adjoining
part type. Closed individual meshes and unobstructed routes can still contain coincident exterior
faces. A short ray that starts inside another solid does not establish visibility; certify the whole
overlap domain before calling it buried. Keep known failing geometry as a witness when changing the
checker, then inspect matched close-ups before baking.

## UV coverage and AO repairs

Read before any bake, and before accepting an AO repair.

For atlas repairs, compare the full matched views as well as the original defect crops. A new layout
may repair one edge while making another exposed face black. Minimum chart-box width, positive
triangle area and zero overlaps do not establish adequate raster coverage of visible subregions. Use
AO-off comparisons to locate candidates, then inspect the actual texture and surface visibility to
distinguish a bad bake from legitimate contact occlusion. Keep the candidate out of delivery while
confirmed regressions remain.

Check the raster coverage of exposed portions of partially embedded faces. When an AO repair fixes
selected points, compare matched whole-view AO-on/off captures at both levels to find new
regressions. Classify suspect dark texels against actual surface visibility before accepting them or
changing geometry; never erase traced occlusion with a global brightness clamp.

## Delivery formats for maps

Read before choosing the delivery format of a map.

Choose delivery formats per map and measure error on actual baked data. Keep lossless masters.
Compare normal direction error and AO value error, file bytes including mipmaps, and the actual
loaded GPU format. A smaller download is not necessarily lower residency or better quality. Keep
data maps linear and preserve their UV channels. Two-channel normal storage requires a matching
decoder and a verified positive-Z convention; a KTX2 container alone does not imply a
glTF-compatible Basis texture.

## Terrain meeting water

When changing the terrain:

When changing terrain beside water, verify actual mesh contacts and its intersection with the water
plane. Manifold closure and source height samples are useful structural checks, but can pass while
the rendered coast contains unintended submerged pockets. Inspect elevated and shoreline views and
measure the resulting footprint before regenerating a shoreline field.

When reviewing it:

For terrain meeting water, inspect the actual water-plane intersection from elevated and shoreline
views. A closed mesh can still contain unintended submerged pockets, and unchanged height-function
samples do not prove that the triangulated surface supports a wall or preserves the coast.
Distinguish actual mesh contact/footprint measurements from source-function assertions.
