# Anti-Aliasing

A slowly turning starburst of 44 thin blue and cream spokes on black, where jagged edges are easy to see. It shows four ways to draw the same scene, from no anti-aliasing to three common methods, so you can compare the edges.

## Run
```sh
npx vgpu registry pull example:anti-aliasing --out ./anti-aliasing
```

Live page: `/examples/anti-aliasing`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Mode | Off, MSAA 4×, SSAA 2× or FXAA (the default) |

## How it works
Each frame runs one or two render passes for the chosen mode (`scene.ts` `render`); all modes draw the spokes with `scene.wgsl`.
- Off: `scene.wgsl` draws straight to the canvas.
- MSAA 4× (multisampling): the spokes go to a target with 4 samples per pixel, which vgpu resolves to one colour per pixel; `resolve.wgsl` copies it to the canvas.
- SSAA 2× (supersampling): the spokes go to a target twice as wide and tall; `resolve.wgsl` averages each 2 x 2 block into one canvas pixel.
- FXAA (fast approximate anti-aliasing): the spokes go to a canvas-sized target; `fxaa.wgsl` finds edges by contrast in brightness and blurs along them.

## Keep in mind
- The canvas renders at the device pixel ratio clamped to 1 to 2. The MSAA, SSAA and FXAA targets follow its size.
- SSAA draws four times the pixels of the canvas. FXAA works on the finished image, so it can also soften detail that is not an edge.
- All targets are created at start and kept, whichever mode is on. Every mode's pipeline is compiled before the first frame.
- The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/anti-aliasing
```
