# Environment Map

A mirror-metal cube spinning in an open sky with clouds, a low sun and dark ground; drag to look around. It shows one 360° image (an equirectangular map: longitude across, latitude down) used both as the background and as every reflection on the cube.

## Run
```sh
npx vgpu registry pull example:environment-map --out ./environment-map
```

Live page: `/examples/environment-map`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag on the canvas | Turns the camera around the cube (pitch limited to about 69 degrees up or down) |

## How it works
- Once, at start (`scene.ts`): `sky.wgsl` paints the sky, sun, clouds and ground into a 2048 x 1024 HDR map.
- Still at start, `blur.wgsl` blurs it horizontally, then vertically, into each smaller level of the map's mip chain (7 levels below the full size).
- Each frame, `metal.wgsl` draws the spinning cube into an HDR target with depth. Each pixel reflects the view direction and samples the map.
- `present.wgsl` samples the map for the background, lays the cube over it, then tone maps to the canvas.

## Keep in mind
- `roughness` in `scene.ts` is 0, a perfect mirror. Raising it samples blurrier mip levels for a rougher metal.
- The map is generated, not loaded from a file. To use a photo, replace the `sky.wgsl` pass with an uploaded equirectangular HDR texture of the same layout.
- The canvas renders at the device pixel ratio clamped to 1 to 2. The page has no panel; the hint fades after the first press.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/environment-map
```
