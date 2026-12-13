# tma-wave-spectrum

Drive a wave field with the wind, the distance it has blown over water and the depth below the waves.
The spectrum and directional swell follow [Horvath (2015)](https://doi.org/10.1145/2791261.2791267).

## Use
```wgsl
import { tmaSpectrum, TmaParams } from "./tma-wave-spectrum.wgsl";
let density = tmaSpectrum(waveVector, params);
```
```ts
import { createTmaWaveSpectrum } from './tma-wave-spectrum';
const sea = await createTmaWaveSpectrum(gpu, { windSpeed: 16, depth: 12 });
sea.set({ swell: 0.6 });
sea.encode(frame, seconds); // sample sea.ocean.texture with sea.ocean.sampler
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| `windSpeed` | 10 | Metres per second, 1–50. |
| `fetch` | 100000 | Distance in metres, 1000–2000000. |
| `depth` | 50 | Metres, 0.5–5000. |
| `direction` | 0 | Travel angle from +X toward +Z in radians, −π to π. |
| `swell` | 0.4 | Elongation of long waves, 0–1. |
| `patchSize` | 256 | Period in metres, 16–2048. |
## Resize and cleanup
```ts
sea.dispose(); // after submission; fixed 256 by 256 field
```
## Keep in mind
- Sample with height and choppy scales near 1; displacements are already in metres.
- Change parameters on `sea`, not its borrowed ocean; encode once per submitted frame.
- The patch cannot show longer waves than its period; depth is constant across the patch.
- The comparison uses depths of 2, 10 and 100 metres from left to right and fetches of 20 and 300 km from top to bottom.
## Check
```sh
pnpm exec vitest run apps/docs/registry/tma-wave-spectrum
```
