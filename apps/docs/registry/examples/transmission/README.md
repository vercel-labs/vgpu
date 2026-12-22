# Transmission

A glass cube on a checkered floor under an open sky, bending and tinting the floor and sky seen through it. It shows screen-space transmission: the scene without the cube is rendered and blurred into a pyramid of sizes first, then the cube reads it back along refracted rays.

## Run
```sh
npx vgpu registry pull example:transmission --out ./transmission
```

Live page: `/examples/transmission`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag; mouse wheel | Orbits the camera (always above the floor); zooms |
| IOR | Index of refraction, 1 to 2.4: how strongly the glass bends light |
| Roughness | Frosting: reads blurrier levels of the pyramid and the sky |
| Chromatic dispersion | Bends red, green and blue by different amounts |
| Refraction | Simple (a fixed thickness) or Double (traces where the ray leaves the back of the cube) |

## How it works
- Once, at start (`scene.ts`): `sky.wgsl` paints the sky into an HDR map, and `blur.wgsl` fills its 8-level mip pyramid for reflections.
- Each frame, `scene-background.wgsl` and `floor.wgsl` draw the scene without the cube into an HDR target.
- `blur.wgsl` blurs it horizontally, then vertically, into 7 smaller levels, and `copyPyramid` copies all of them into one mipmapped texture.
- `glass.wgsl` draws the cube over the scene: it refracts each ray, samples the pyramid at a level set by roughness, and adds a sky reflection weighted by angle (Fresnel).
- `present.wgsl` tone maps to the canvas.

## Keep in mind
- The cube only refracts what the frame already shows: nothing off screen or behind another object appears through it.
- Each frame submits three times: the scene and blurs, the copy into the pyramid, then the glass and present (`renderScene`).
- The panel uses `lil-gui`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/transmission
```
