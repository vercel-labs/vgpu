# Raymarched fractal

A Sierpiński tetrahedron (a pyramid made of smaller and smaller pyramids) lit from one side against black, with a faint glow on its brightest edges. It shows a fractal raymarched from a distance function, followed by a small HDR bloom, drawn only when the view changes.

## Run
```sh
npx vgpu registry pull example:raymarched-fractal --out ./raymarched-fractal
```

Live page: `/examples/raymarched-fractal`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas | Orbits the camera; pitch is limited to about 66 degrees up or down |

## How it works
- `fractal.wgsl` scales space 6 times about the nearest of the tetrahedron's four corners to get the distance to the fractal, and marches each view ray up to 96 steps into an HDR target.
- `bright-pass.wgsl` keeps the bright parts in a bloom target at most 360 px tall.
- `blur.wgsl` blurs it horizontally, then vertically.
- `composite.wgsl` adds the bloom, tone maps, and writes the canvas (`pipeline.ts` `renderScene`).

## Keep in mind
- There is no frame loop: a frame is drawn when you drag, when the canvas resizes, or when the device pixel ratio changes.
- More levels add detail but make every step of the march cost more.
- The canvas renders at the device pixel ratio clamped to 1 to 1.6. There is no zoom.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/raymarched-fractal
```
