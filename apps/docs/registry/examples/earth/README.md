# Earth

Earth from space, built from day and night satellite photos, with city lights on the night side, procedural clouds and a thin blue atmosphere. You can move the sun, step through the seasons and draw reference lines on the ground. It opens over California at the December solstice.

## Run
```sh
npx vgpu registry pull example:earth --out ./earth
```

Live page: `/examples/earth`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas | Orbits the camera around the planet |
| Mouse wheel | Zooms in and out |
| Time of day | Moves the sun around the planet (0 to 360 degrees) |
| Auto rotate | Turns Earth on its axis, 4 degrees per second; on by default |
| Rotate | Sets Earth's turn by hand; turns Auto rotate off |
| Time of year (labelled with the current season, equinox or solstice) | Moves Earth around its orbit, in degrees from the March equinox |
| Seasons | Jumps to the start of a northern spring, summer, fall or winter |
| Reference lines | Shows the axis, equator, tropics, polar circles and prime meridian, each with its own switch |
| Grid | Shows latitude and longitude lines every 10, 15 or 30 degrees |

## How it works
- At start (`renderer.ts`), `bake-surface.wgsl` and `bake-clouds.wgsl` paint a surface and a cloud map, both 2048 x 1024. The photos load alongside; if one fails, the baked surface stands in for it.
- `planet.ts` leans the axis 23.44 degrees and turns the lean with the time of year, so the north pole tips toward the sun in June and away in December.
- `earth.wgsl` shades the planet and draws the latitude lines, prime meridian and grid from each point's position on the sphere. `axis.wgsl` draws the axis at a fixed pixel width.
- The planet, axis and `atmosphere.wgsl` shell share a multisampled target with depth; `overlay.wgsl` lays it over the stars and sun from `sky.wgsl`.
- `bright-pass.wgsl` and four `blur.wgsl` passes make the bloom, and `composite.wgsl` adds it, tone maps, and adds a vignette and grain.

## Keep in mind
- The photos are in `apps/docs/public/examples/earth/`, not in the pulled files; a pulled copy must serve `day.jpg` and `night.jpg` at `/examples/earth/`. They are the three.js copies of [Solar System Scope](https://www.solarsystemscope.com/textures/) maps, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), so keep the credit.
- `earth.wgsl` caps the planet's colours at 0.7 so that only the sun blooms; raise the cap and the planet will bloom too.
- The canvas renders at the device pixel ratio clamped to 1 to 2. Zoom stops at 1.25 and 24 planet radii.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/earth
```
