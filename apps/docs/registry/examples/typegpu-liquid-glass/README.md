# TypeGPU Liquid Glass

A glass logo over moving streams of coloured light, which it bends and magnifies at its edges. It shows shaders written as TypeScript functions with the `typegpu` library, translated to WGSL at load time and drawn by vgpu.

## Run
```sh
npx vgpu examples pull typegpu-liquid-glass --out ./typegpu-liquid-glass
```

Live page: `/examples/typegpu-liquid-glass`.

## How it works
- Every shader is a TypeScript function marked `"use gpu"` in `renderer.ts`. `tgpu.resolve` turns each into WGSL, and `prepareShader` makes it a source vgpu can run.
- Once, at start, `sdfBakeFragment` draws the logo's distance field (distance to its outline) into a 1024 x 1024 target.
- Still at start, `gradientFragment` takes the field's slope, and 16 pairs of horizontal and vertical blurs smooth it into the shape of the glass edge.
- Each frame, one full-screen pass (`fragmentFn`) draws the light streams, bends them through the logo using the field and smoothed slope, and tone maps to the canvas.

## Keep in mind
- The translation to WGSL runs once per page load and is cached for every later scene (`shaderSources`).
- The logo shape lives in the distance functions `logoUpperSdf` and `logoLowerSdf`; changing them changes what is baked.
- There are no controls. The folder has no unit tests: the check renders the example headlessly and compares it with its stored thumbnails.

## Check
```sh
pnpm --filter docs thumbs:check -- --only typegpu-liquid-glass
```
