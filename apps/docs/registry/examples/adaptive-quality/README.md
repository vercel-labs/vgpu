# Adaptive Quality

A glowing aurora-like cloud that drifts on a black background, with a label that names the quality tier on screen and why. It shows a page that starts on an expensive pipeline and switches once to a cheaper one when the GPU, the battery or the frame rate suggest it.

## Run
```sh
npx vgpu registry pull example:adaptive-quality --out ./adaptive-quality
```

Live page: `/examples/adaptive-quality`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Drag | Orbit around the cloud; the sky and stars stay fixed to the world as you turn |
| Wheel or pinch | Move closer or further |
| Arrow keys, + and - | Orbit and zoom when the canvas has focus |
| AUTO | Starts on High and may drop to Low once, when a signal asks for it |
| HIGH, LOW | Forces that tier; the signals stop |

## How it works
- `quality-controller.ts` builds the new tier off-screen and compiles its shaders before it replaces the old one, so the old tier stays on screen until the new one is ready.
- High (`scene.ts`): `field.wgsl` raymarches the cloud in 48 steps into an HDR (high dynamic range) target.
- `orbit-controls.ts` turns pointer input into an `orbitRig` eased with `smoothRig`; `field.wgsl` builds each pixel's ray from its yaw, pitch and distance and marches the same 5 units around the pivot from any distance.
- High, then: `bloom-extract.wgsl` keeps the bright parts at half resolution, `bloom-blur.wgsl` blurs them horizontally and vertically, and `composite.wgsl` adds the glow and tone maps to the canvas.
- Low: `field.wgsl` alone, with 16 steps, tone mapped in the shader and drawn straight to the canvas.
- In Auto, after the first High frame, `quality-signals.ts` starts three checks: the GPU tier, the battery, and the presented frame rate (`frame-health.ts`). The first that asks for Low wins.

## Keep in mind
- High renders at the device pixel ratio clamped to 1 to 2, Low at 1 (`quality.ts`).
- Low is asked for by a mobile, blocklisted or low-benchmark GPU, by a battery at 30% or less that is not charging, or by presented frames below 80% of the display rate (capped at 90 fps) over 2 s of visible time.
- The GPU tier comes from `@pmndrs/detect-gpu`, which fetches its benchmark tables from a CDN unless `createRenderer` gets a `benchmarksUrl`. The page does not pass one.
- Auto never goes back up to High by itself; pick AUTO again to restart on High.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/adaptive-quality
```
