# Marching cubes

Turn a grid of densities into triangles you can draw without reading them back.
This follows [Lorensen and Cline, SIGGRAPH 1987, section 4](https://people.eecs.berkeley.edu/~jrs/meshpapers/LorensenCline.pdf).

## Use

```ts
import { frame, storage } from 'vgpu';
import { createMarchingCubes } from './marching-cubes';

const field = storage(gpu, 8 * 4);
field.write(new Float32Array([1, -1, -1, -1, -1, -1, -1, -1]));
const mesh = await createMarchingCubes(gpu, { size: [2, 2, 2] });
frame(gpu, f => mesh.encode(f, field));
// In a later render pass, bind mesh.vertices as array<vec4f> and use:
// pass.draw(surface, { indirect: mesh.indirect });
```

## Options

| Name | Default | Meaning |
| --- | --- | --- |
| `size` | required | Sample counts `[x, y, z]`, each at least two; store f32 values with x changing fastest, then y, then z. |
| `isoLevel` | `0` | Values at or above this are inside; change it with `mesh.set({ isoLevel: 1 })`. |

## Keep in mind

- Call `encode` once per frame and read only the first `indirect[0]` vertices, in grid units with w = 1 and winding toward lower values.
- To read `mesh.vertices` in a vertex shader, request `maxStorageBuffersInVertexStage: 1` at device creation.
- Budget 192 bytes of vertices and 12 bytes of scratch per cell plus the table and scan; the vertex buffer must fit one storage binding.
- Use finite samples with representable differences; exact ties can collapse triangles and ambiguous faces can leave cracks.
- Call `mesh.dispose()` when finished or before recreating for another size; the input stays yours.

## Check

```sh
pnpm registry:check marching-cubes
```
