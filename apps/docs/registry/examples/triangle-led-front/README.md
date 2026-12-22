# Triangle LED Hero

A dark floor with a triangle outlined by 72 small LEDs that glow, light the floor around them, and brighten near the pointer. It shows lighting computed from many small emitters into a floor radiance texture, drawn with render bundles that are recorded at setup and on resize.

## Run
```sh
npx vgpu registry pull example:triangle-led-front --out ./triangle-led-front
```

Live page: `/examples/triangle-led-front`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the pointer over the canvas | Lights the LEDs near it; inside the triangle the whole outline brightens |
| Click or tap the canvas | Turns the colour wash of the LEDs on or off |
| Mode | Default, or highlight Edge 1, 2 or 3 |

## How it works
- Once, at start (`scene-renderer.ts`): `floor-noise.wgsl` renders a 500 x 500 noise texture for the floor.
- Each frame, `led-buffer.ts` computes the colour and glow of every LED on the CPU from the time, the pointer and the mode, and writes them to a storage buffer.
- `led-emitters.wgsl` draws the LEDs into an HDR light texture at the simulation size (`light-sources-raw.ts`).
- `direct-triangle-raycast.wgsl` casts light from the triangle's edges across the floor into a radiance target.
- `themes/dark/main-scene-floor.wgsl` combines radiance, emitters and noise, tone maps, and writes the canvas. Each of these passes replays a bundle.

## Keep in mind
- The simulation is at least 360 px tall and is scaled to fit the canvas (`sim-sizing.ts`, `settings.ts`).
- There are 24 LEDs per edge (`LEDS_PER_EDGE` in `settings.ts`); the buffer and shaders follow that number.
- The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/triangle-led-front
```
