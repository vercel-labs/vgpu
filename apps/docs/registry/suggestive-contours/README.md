# Suggestive contours

Draw lines along folds that almost turn away from the eye, as in [DeCarlo et al. 2003](https://gfx.cs.princeton.edu/pubs/DeCarlo_2003_SCF/DeCarlo2003.pdf).
Instead of the 2003 per-view gradient, use [Rusinkiewicz 2004](https://gfx.cs.princeton.edu/pubs/Rusinkiewicz_2004_ECA/curvpaper.pdf) on the CPU and [DeCarlo et al. 2004](https://gfx.cs.princeton.edu/pubs/DeCarlo_2004_IRO/npar04sug.pdf) in the shader.

## Use

```wgsl
import { SuggestiveContourCurvature, suggestiveContourValue, suggestiveContourTest } from "./suggestive-contours.wgsl";
// In the vertex shader, eye points from the vertex toward the camera.
let c = SuggestiveContourCurvature(p.first.xyz,p.first.w,p.second.xyz,p.second.w,p.tensor);
let k = suggestiveContourValue(p.normal,eye,c);
let test = suggestiveContourTest(p.normal,eye,c,0.0);
```

```ts
import { meshCurvature } from './suggestive-contours';
const vertices = meshCurvature(positions, indices);
const attributes = vertices.map(({ normal, u, k1, v, k2, derivative }) => ({
  normal, first: [...u, k1], second: [...v, k2], tensor: derivative,
}));
```

## Keep in mind

- Use packed xyz positions and consistently wound, welded triangles; malformed triples or indices throw `RangeError`.
- Refit after deforming the mesh, not when moving the camera; use one coordinate space throughout.
- Interpolate `k` and `test.derivative` across triangles and draw front-facing zero crossings of `k` where the derivative is positive.
- `test.accepted` checks facing and strength at a sample; raise the last argument in inverse squared mesh units to hide faint lines.
- A head-on view returns zero and fails the test; noisy or coarse meshes can produce broken strokes.

## Check

`pnpm exec vitest run apps/docs/registry/suggestive-contours`
