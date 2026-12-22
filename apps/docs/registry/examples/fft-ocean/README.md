# Particles ocean

A dark ocean drawn as a field of glowing points that rise and fall with the waves toward the horizon. It shows an ocean surface computed with an inverse FFT (fast Fourier transform: it turns a list of wave frequencies into heights on a grid), all in render passes.

## Run
```sh
npx vgpu registry pull example:fft-ocean --out ./fft-ocean
```

Live page: `/examples/fft-ocean`.

## How it works
Each frame runs these passes in order (`renderer.ts` `renderGraph`), all on a 512 x 512 grid until the particles.
- On the first frame, and again after a resize (which rebuilds every target): `noise.wgsl` fills a random texture, and `initial-spectrum.wgsl` turns it into the starting wave spectrum for the wind in `tuning.ts`.
- `spectrum.wgsl` moves every wave forward in time.
- `ifft-stage.wgsl` runs 18 times (9 across, then 9 down; `ocean-graph.ts` lists them) to turn the spectrum into a displacement map.
- `normal-foam.wgsl` derives surface normals and foam from the displacement.
- `particles.wgsl` draws one point per grid cell (262,144) at its displaced height into an HDR target, fading with distance.
- `bloom-bright.wgsl`, five levels of `bloom-blur.wgsl` and `bloom-composite.wgsl` add the glow; `present.wgsl` writes the canvas.

## Keep in mind
- Needs `rgba32float` render targets for the simulation.
- The grid size, 512, is written in both `ocean-graph.ts` and `noise.wgsl`, and the 18-stage table assumes it. Change them together.
- Wind, wave height and choppiness are in `tuning.ts`. The camera is fixed and there are no controls.
- The canvas renders at the device pixel ratio clamped to 1 to 1.6.

## Check
```sh
pnpm exec vitest run apps/docs/registry/examples/fft-ocean
```
