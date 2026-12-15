# Bitonic sort

Sort unsigned 32-bit keys on the GPU and carry a 32-bit value with each key.
This follows [Batcher’s sorting networks (1968)](https://www.cs.kent.edu/~batcher/sort.pdf).

## Use

```ts
import { frame, storage } from 'vgpu';
import { createBitonicSort } from './bitonic-sort';

const sort = await createBitonicSort(gpu, { count: 3 });
const input = storage(gpu, 24, 'read-write');
const output = storage(gpu, 24, 'read-write');
input.write(new Uint32Array([3, 8, 1, 9, 1, 2]));
frame(gpu, f => sort.encode(f, input, output));
await gpu.settled();
new Uint32Array(await output.read()); // [1, 2, 1, 9, 3, 8]
sort.dispose();
```

## Options

| Name | Default | What it changes |
| --- | --- | --- |
| `count` | required | Number of pairs, from 1 to 8,388,608; recreate the sorter to change it. |

## Keep in mind

- Use separate buffers of at least eight bytes per pair; the input and any extra output bytes stay untouched.
- Equal keys sort by increasing value, not input order.
- For farthest first, subtract each unsigned distance key from `0xffffffff` before sorting.
- Later passes in the same frame can use the output without reading it back.
- A million pairs take 210 dispatches in one compute pass, with no extra storage buffer.

## Check

```sh
pnpm registry:check bitonic-sort
```
