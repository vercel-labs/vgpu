# Matcap Shading

A polished sphere with a soft raised pattern, turning and tilting under studio light. It shows matcap shading: the lighting is baked once into a picture of a lit ball, and every pixel then looks up the colour for its normal instead of computing lights.

## Run
```sh
npx vgpu registry pull example:matcap --out ./matcap
```

Live page: `/examples/matcap`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the solid; it keeps turning on its own, and the lighting stays put because it lives in view space |
| Wheel or pinch | Move closer or further |
| Arrow keys, + and - | Orbit and zoom when the canvas has focus |

## How it works
- Once, at start (`scene.ts`): `bake-matcap.wgsl` paints a lit ball (a key light with a highlight, a cool fill from below and a rim) into a 512 x 512 `rgba16float` target.
- `scene.ts` builds a finely subdivided icosphere with `vgpu/scene`.
- Each frame, `matcap.wgsl` turns the sphere by two angles from the time, in the vertex shader.
- The vertex shader also tilts each normal by a height pattern, so the lookup changes as the sphere turns.
- The fragment shader moves the normal into view space and reads the matching texel of the baked ball. That one fetch is all the lighting.
- `orbit-controls.ts` turns pointer input into a goal `orbitRig` and eases a second rig toward it with `smoothRig`; `scene.ts` builds the view from that rig.

## Keep in mind
- The lighting is fixed to the camera: it does not change with the scene, and there are no shadows or reflections of other objects.
- A plain sphere would read the same texels as it turns and look still; the relief is what makes the spin visible.
- To change the look, edit the lights in `bake-matcap.wgsl` or load another matcap image into the same slot.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/matcap
```
