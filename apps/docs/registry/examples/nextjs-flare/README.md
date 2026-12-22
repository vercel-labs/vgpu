# Next.js Flare

The Next.js "N" logo on black, lit at its edges by a moving light that throws soft rays of glow across the screen. It shows a light-scattering effect built from a few full-screen passes: a rim light, a blur, and a short ray walk per pixel jittered by blue noise.

## Run
```sh
npx vgpu registry pull example:nextjs-flare --out ./nextjs-flare
```

Live page: `/examples/nextjs-flare`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the mouse over the canvas | The light follows the pointer; when it leaves, the light drifts on its own again (touch is ignored) |

## How it works
- At start, `logo-raster.ts` draws the logo from inline SVG onto a 2D canvas, and `pipeline.ts` uploads it with a 128 x 128 blue-noise texture (`blue-noise-128.ts`).
- `logo.wgsl` places the logo into a scene target, only on the first frame and after a resize.
- Each frame, `rim.wgsl` lights the logo's edges from the light position.
- `blur.wgsl` blurs that rim horizontally, then vertically.
- `composite.wgsl` walks 48 steps from each pixel toward the light to gather glow, offsets the start by blue noise to hide banding, and writes the canvas.

## Keep in mind
- The renderer draws at most every 33 ms, about 30 fps.
- Without a pointer, the light follows a slow built-in path; the pointer takes over smoothly and hands back after it leaves.
- Blue noise (noise without clumps) turns the step pattern of a short ray walk into fine grain.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/nextjs-flare
```
