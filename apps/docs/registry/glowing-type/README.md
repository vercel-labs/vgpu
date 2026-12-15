# Glowing type

A sign spelling “haze” shines through drifting fog. Drag the dark discs to see how the letters cast overlapping soft shadows.

## Run
Open `/examples/glowing-type` or `/preview/examples/glowing-type` in the docs app.
The gallery command `npx vgpu examples pull glowing-type --out ./glowing-type` does not yet serve registry examples.

## Controls
- Drag either disc to move it or drag the background to pan.
- Focus the canvas and use the arrow keys for the larger disc; hold Shift for the smaller one.
- Open Controls for zoom, fog density and reset.

## How it works
- Cast two rays through the quadratic letter outlines at each pixel.
- Turn the inner edge into a narrow light source and colour it in Oklab.
- Trace light around the discs on a four-pixel grid. Filter it horizontally and vertically before shading the fog, keeping the lettering sharp.
- Add a little bloom to the glass, then tone map and add fine grain.

## Uses
`quadratic-glyph-coverage`, `jump-flood`, `radiance-cascades-2d`, `oklab-color`, `pyramid-bloom`, `improved-perlin-noise`, `pcg-hash`.

## Keep in mind
- The outline subset comes from Geist SemiBold 1.2.0 under [SIL OFL 1.1](ofl.txt).
- The field is capped at 2048 pixels per side; the outline is evaluated again at every zoom.
- Small lights can leak through the edges of a disc and reduced motion freezes the fog.

## Check
```sh
pnpm exec vitest run apps/docs/registry/glowing-type
```
