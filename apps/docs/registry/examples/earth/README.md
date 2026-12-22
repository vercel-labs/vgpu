# Earth

A planet with oceans, continents, clouds and city lights on its night side, wrapped in a thin blue atmosphere against stars and a glowing sun. It shows textures generated on the GPU once at start, a separate MSAA (multisampled) pass for the planet, and an HDR bloom that only the sun is bright enough to trigger.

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
| Auto rotate | Moves the sun around the planet, 4 degrees per second |
| Sun | Sets the sun's angle (0 to 360); turns Auto rotate off |

## How it works
- Once, at start (`renderer.ts` `bakeMaps`): `bake-surface.wgsl` paints the land, ocean and night-light map, and `bake-clouds.wgsl` the cloud map, both 2048 x 1024.
- Each frame, `sky.wgsl` draws stars, dust and the sun into an HDR target.
- `earth.wgsl` shades the planet (day, night, clouds, sunset) and `atmosphere.wgsl` draws the atmosphere shell, both into a multisampled target with depth.
- `overlay.wgsl` lays the planet over the sky.
- `bright-pass.wgsl` keeps only what is brighter than the planet can be, that is the sun; four `blur.wgsl` passes spread it at a lower resolution.
- `composite.wgsl` adds the bloom, tone maps, and adds a vignette and grain.

## Keep in mind
- The canvas renders at the device pixel ratio clamped to 1 to 2. Bloom runs at most 360 px tall.
- The bloom threshold only isolates the sun because the planet's colours stay below it; brighter planet colours will bloom too.
- Zoom is limited to 1.25 to 24 planet radii, and the camera pitch to about 83 degrees up or down.
- The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/earth
```
