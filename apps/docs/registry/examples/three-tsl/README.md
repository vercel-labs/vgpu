# Lava material

A sphere, knot or plane of glowing lava: dark cracked crust over molten orange seams, lit by a dusk sky. It shows procedural shading written as plain WGSL functions and used inside a three.js node material through `tslExports` from `vgpu/three`.

## Run
```sh
npx vgpu registry pull example:three-tsl --out ./three-tsl
```

Live page: `/examples/three-tsl`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag the object | Rotates it; the rotation eases toward where you drag |
| mesh | Sphere, knot or plane |

## How it works
- `lava.wgsl` and `noise.wgsl` define the lava as exported WGSL functions: crust, cracks, glow, relief and a blackbody colour ramp.
- `tslExports` turns those functions into three.js shader nodes (`lava-material.ts`, `bake-lava.ts`).
- At start, `bake-lava.ts` evaluates the slow noise fields once into texture atlases, so the live material samples textures instead of re-running the noise per pixel.
- `lava-material.ts` wires the nodes into the surface slots of a `MeshPhysicalNodeMaterial`: colour, emissive, roughness, clearcoat, metalness, iridescence, normal and vertex position.
- three.js's `WebGPURenderer` draws the scene every frame with ACES tone mapping, lit by an HDR sky from `/examples/three-tsl/sunset.exr` (`environment.ts`).

## Keep in mind
- The renderer refuses to start without WebGPU instead of letting three.js fall back to WebGL2.
- The sky image is a file in `apps/docs/public/examples/three-tsl/`, not in the pulled files; a pulled copy must serve it at that path.
- The folder has no unit tests: the check renders the example headlessly and compares it with its stored thumbnails.
- The panel uses `lil-gui`. See the three.js guide at `/docs/guides/threejs`.

## Check
```sh
pnpm --filter docs thumbs:check -- --only three-tsl
```
