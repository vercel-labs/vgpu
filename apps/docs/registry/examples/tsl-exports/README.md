# Three.js WGSL modules

A glossy sphere with diagonal bands of deep blue and orange, turning slowly on a dark blue background. It shows the smallest use of `tslExports` from `vgpu/three`: one WGSL function exported from a module and used as a three.js shader node.

## Run
```sh
npx vgpu registry pull example:tsl-exports --out ./tsl-exports
```

Live page: `/examples/tsl-exports`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the sphere; it keeps turning on its own |
| Wheel or pinch | Move closer or further |

## How it works
- `surface.wgsl` exports one function, `surfaceColor(position)`, that mixes two colours in sine bands across the position.
- `renderer.ts` passes the imported module to `tslExports` and asks for `surfaceColor`, which comes back as a callable node.
- That node is called with `positionLocal` and set as the `colorNode` of a `MeshPhysicalNodeMaterial`; three.js lights the result as usual.
- three.js's `WebGPURenderer` draws the scene every frame and turns the sphere a little each time; three.js's `OrbitControls` moves the camera, with damping so it glides to a stop.

## Keep in mind
- The type `SurfaceExports` in `renderer.ts` describes the function's arguments by name; keep it in step with the WGSL signature.
- The renderer refuses to start without WebGPU instead of letting three.js fall back to WebGL2.
- For a larger case with many material slots and baked textures, see the Lava material example (`three-tsl`) and the guide at `/docs/guides/threejs`.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/tsl-exports
```
