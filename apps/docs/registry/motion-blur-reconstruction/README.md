# motion-blur-reconstruction

Blur moving shapes across their edges while keeping sharp foreground objects in front.
This follows [McGuire and colleagues (2012)](https://casual-effects.com/research/McGuire2012Blur/McGuire12Blur.pdf).

## Use
```ts
const blur = createMotionBlurReconstruction(gpu, { size: color.size });
blur.encode(frame, color, velocity, depth);
shade.set({ image: blur.output });
```
## Options
| Name | Default | What it changes |
| --- | --- | --- |
| size | required | Width and height in pixels from 1 to 4096. |
## Resize and cleanup
```ts
blur.resize(size); // resize the inputs and bind blur.output again
blur.dispose();
```
## Keep in mind
- Supply linear float RGBA and positive camera depth in metres in red, not hardware depth.
- Velocity is current minus previous pixel position times half the shutter fraction, right and down positive.
- Use float RG or RGBA for velocity; the radius stops at 16 pixels.
- Call once per frame before tone mapping; the output is rgba16float.
- Crossing motions can pick the wrong direction because each tile follows its fastest neighbour.
## Check
`pnpm exec vitest run apps/docs/registry/motion-blur-reconstruction`
