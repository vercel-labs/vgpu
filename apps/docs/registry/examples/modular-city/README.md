# Modular City

A miniature city of blocky buildings on a pale ground, which you orbit and click to select and edit a building. It shows neighbourhoods built as `vgpu/scene` groups of instances, and picking done on the GPU: the frame renders object IDs around the pointer and reads them back once.

## Run
```sh
npx vgpu registry pull example:modular-city --out ./modular-city
```

Live page: `/examples/modular-city`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag; wheel or pinch | Orbits the camera; zooms |
| Click or tap a building | Selects it and its neighbourhood |
| Selection folder | Neighbourhood, previous and next building, recolor, delete building, add building |
| Neighborhood offset | Moves the selected neighbourhood (x, z) and lifts it (0 to 3) |
| Layout | Population (256 to 2048 buildings) and reset layout |
| View | Idle orbit and tilt-shift blur |

## How it works
- `layout.ts` plans the neighbourhoods and `city.ts` builds them as groups whose buildings are instance records.
- Each frame, `city.sync()` updates the world matrices that changed and each mesh's instance buffer is published (`pipeline.ts`).
- Shadow pass: `shadow.wgsl` renders a 2048 x 2048 depth map from the fixed sun, only when a building moved.
- Scene pass into a multisampled target: `ground.wgsl`, the buildings (`city.wgsl`), an outline around the selection, and a tinted see-through view of its hidden parts.
- On a click, a pick pass draws building IDs into a 32 x 32 target around the pointer (`pick.wgsl`, `picking.ts`), which is read back. `present.wgsl` writes the canvas, with the tilt-shift blur.

## Keep in mind
- vgpu has no built-in picking: `picking.ts` is the example's own, one pass and one readback per click.
- The see-through tint uses a stencil buffer to mark visible faces of the selection.
- Every action has a panel control, so the city can be edited by keyboard.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/modular-city
```
