# Holographic Card

A dark graphite card with small lettering and a triangle outline; as the pointer comes near, it tilts toward it and rainbow foil engravings appear. It shows a holographic foil drawn in one fragment shader, coloured by a model of light diffracting off fine grooves.

## Run
```sh
npx vgpu registry pull example:holographic-card --out ./holographic-card
```

Live page: `/examples/holographic-card`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Move the pointer toward the card | Reveals the foil from about one card width away, tilts the card and moves the light |
| Move the pointer away, or lift a touch | Fades the foil out and levels the card |

## How it works
- `scene.ts` uploads the lettering, stored in `lettering.ts` as a run-length encoded 1024 x 1456 mask, into an `r8unorm` texture.
- The whole card is one fragment shader, `shader.wgsl`, drawn by an `effect` over the canvas.
- The shader draws the card and outlines from distance functions, then the wavy engravings and a recursive triangle pattern.
- It colours the foil with a diffraction model (light split by fine grooves into a spectrum) over a softer pearl tint, using the tilt and light position.
- Each frame, `renderer.ts` eases the tilt, light and reveal toward the pointer and sets them as uniforms.

## Keep in mind
- Nothing moves on its own: without the pointer the card is still, but the loop still draws at up to 60 fps.
- With reduced motion on, the card does not tilt and changes apply at once.
- The lettering is baked: changing the text means regenerating the mask with `tools/bake-lettering.js` in the repository.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/holographic-card
```
