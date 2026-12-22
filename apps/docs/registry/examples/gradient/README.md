# Simple Gradient

A still colour field: navy at the top left, pink at the top right, green at the bottom left and pale yellow at the bottom right. It shows the smallest vgpu program: one fragment shader drawn over the whole canvas.

## Run
```sh
npx vgpu registry pull example:gradient --out ./gradient
```

Live page: `/examples/gradient`.

## How it works
- `renderer.ts` gets a device with `init`, and a canvas surface with `surface` at the device pixel ratio clamped to 1 to 2.
- `effect` wraps `shader.wgsl`. The file has no vertex entry, so vgpu adds a full-screen triangle that passes `uv` to the fragment shader, from (0, 0) at the top left to (1, 1) at the bottom right.
- `shader.wgsl` sets red from `uv.x`, green from `uv.y`, and blue from a soft vignette around the centre.
- `frameLoop` draws the effect into the canvas in one pass every frame.

## Keep in mind
- The image does not change, but `frameLoop` redraws it every frame, which also covers resizes. To save power, draw once per resize instead.
- There is no resize code: the surface follows the canvas size by itself. There are no controls.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/gradient
```
