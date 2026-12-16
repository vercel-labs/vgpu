# Anisotropic Kuwahara

Smooth grain into patches of colour without washing out the edges of a photo or render.
Based on [Kyprianidis, Kang and Döllner (2009)](https://www.kyprianidis.com/p/pg2009/).

## Use

```ts
import { frame } from 'vgpu';
import { createAnisotropicKuwahara } from './anisotropic-kuwahara';

const filter = createAnisotropicKuwahara(gpu, { radius: 6, sectors: 8 });
frame(gpu, current => filter.encode(current, input, painted));
```

## Options

| Name | Default | What it changes |
| --- | --- | --- |
| `radius` | 6 | Larger patches cost more; use whole pixels from 1 to 16. |
| `sectors` | 8 | Use 4 for softer boundaries and fewer samples of the weight table. |

## Resize and cleanup

```ts
filter.set({ radius: 4 }); // next frame
filter.resize([width, height]); // after resizing both images
filter.dispose(); // after the last frame
```

## Keep in mind

- Use a sampled input target and a different output target or surface of the same size.
- Keep RGB between 0 and 1; the filter copies the centre pixel’s alpha.
- The first frame sets the size; the five passes reuse 16 bytes of scratch space per pixel.
- The preview shows the original on the left and the filter on the right.

## Check

`pnpm registry:check anisotropic-kuwahara`
