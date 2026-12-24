# Torchlit castle

Knock down a castle of 10,000 loose stones at dusk. WebAssembly bytes, checked by [Zero](https://github.com/vercel-labs/zerolang), work out the fall on several threads, and rays trace the light of 93 torches through it.

## Run
```sh
npx vgpu registry pull example:torchlit-castle --out ./torchlit-castle
```

Live page: `/examples/torchlit-castle`.

## Controls
| Control or gesture | What it changes |
| --- | --- |
| Tap; Enter or Space; Throw a ball | Throws a steel ball where you point, or somewhere at the castle |
| Drag or arrow keys; wheel, pinch, + or - | Looks around; moves closer |
| Slow motion | A fifth of the speed |
| Rebuild (R) | Puts every stone back |
| Quality | Auto keeps 60 frames a second by drawing less; High and Low stay as they are |

## How it works
- `castle.ts` and `masonry.ts` lay the stones. Nothing is glued: every wall stands by its weight.
- `physics/engine.hex` is the engine, a commented file of bytes that `physics/build.mjs` packs and verifies. `simulation.ts` runs it in workers, a few steps ahead of the picture.
- Each frame moves the bodies on the GPU, refits `refit-bvh` around them and draws them in one bundle.
- `passes/light.wgsl` sends two rays a texel, to a torch and to the sky or a bounce. `gather.wgsl` and `filter.wgsl` clean up the noise.
- `passes/air.wgsl` is a small fluid: falling stones stir up dust, and the light in it is traced too.
- `quality.ts` picks how many pixels to draw, and `edge-adaptive-upscale` fills the display.

## Keep in mind
- Threads need an isolated page: send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` with it, and the second with its worker scripts too. Without them one thread does it all, and a big fall may play slower.
- Any number of threads gives the same fall, to the last bit.
- Request `maxStorageBuffersInVertexStage: 3` at device creation.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/torchlit-castle
```
