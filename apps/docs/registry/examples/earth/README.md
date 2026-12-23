# Earth

Move the sun and watch daylight cross the planet while city lights come on behind it. Step through the seasons to see Earth's tilt turn each pole toward the sun.

## Run
Live page: `/examples/earth`.
Pull: `npx vgpu registry pull example:earth --out ./earth`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag, mouse wheel | Orbit the camera and zoom |
| Time of day | Move the sun around the planet |
| Auto rotate | Turn Earth on its axis |
| Rotate | Set Earth's turn and stop Auto rotate |
| Season slider | Move Earth around its orbit; the label names the season |
| Seasons | Jump to an equinox or solstice |
| Reference lines | Show the axis, equator, tropics, polar circles or prime meridian |
| Grid | Show latitude and longitude lines every 10, 15 or 30 degrees |

## How it works
- `bake-clouds.wgsl` paints the clouds, and `bake-surface.wgsl` paints a surface that stands in until the day and night photos load.
- `planet.ts` keeps the axis at 23.44 degrees and sets which way it leans for the time of year.
- `earth.wgsl` shades day, night and clouds, and draws the reference lines and grid; `axis.wgsl` draws the axis.
- `atmosphere.wgsl` adds the blue rim, and `overlay.wgsl` lays the planet over the stars and sun from `sky.wgsl`.
- `bright-pass.wgsl` and `blur.wgsl` make the sun's bloom before `composite.wgsl` applies tone mapping and grain.

## Keep in mind
- The photos are in `apps/docs/public/examples/earth/`, not in the pulled files; a pulled copy must serve them at `/examples/earth/`.
- Credit the photos to [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The clouds are procedural.
- Planet colours are capped so that only the sun blooms.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/earth
```
