# Flow XDoG lines

Turn an image into an ink drawing with lines that follow its edges.
Based on [Winnemöller, Kyprianidis and Olsen (2012)](https://users.cs.northwestern.edu/~sco590/winnemoeller-cag2012.pdf).

## Use
```ts
import { frame } from 'vgpu';
import { createFlowXdogLines } from './flow-xdog-lines';

const filter = createFlowXdogLines(gpu, { sigma: 1.4, k: 1.6, p: 20 });
frame(gpu, current => filter.encode(current, input, ink));
```

## Options

| Name | Default | What it changes |
| --- | --- | --- |
| `sigma` | 1.4 | Raise for wider lines (0.5–8 pixels). |
| `k` | 1.6 | Width ratio of the two blurs (1–3); 1 removes edge emphasis. |
| `p` | 20 | Raise to bring out faint edges (0–200). |
| `flowSigma` | 3 | Raise to join short strokes (0.5–20 pixels). |
| `epsilon` | 0.45 | Brightness above which the drawing is white (0–1). |
| `phi` | 8 | Raise for a steeper transition to black (0–200). |

## Resize and cleanup

```ts
filter.set({ epsilon: 0.25 }); // next frame
filter.resize([width, height]); // after resizing both images
filter.dispose(); // after the last frame
```

## Keep in mind
- Use a filterable target with linear RGB in [0,1] and a different output target or surface of the same size.
- The preview shows the original on the left and the drawing on the right, with alpha unchanged.
- The first frame sets the size; seven passes reuse 24 bytes per pixel of scratch space.

## Check
`pnpm registry:check flow-xdog-lines`
