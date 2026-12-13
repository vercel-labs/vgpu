import { loopBlinnTriangulate } from '../loop-blinn-curves/loop-blinn-curves';
import { msdfLayout } from '../msdf-text/msdf-text';
import atlas from '../msdf-text/atlas.json';
import { geometry, draw, texture, sampler, type Gpu } from 'vgpu';
import shader from './passes/lettering.wgsl';

function layout(w: number, h: number) {
  const stream: number[] = [];
  const portrait = w / h < 1.23;
  const unit = Math.min(w, portrait ? h * 0.86 : h * 1.78);
  const x = portrait ? w * 0.09 : w * 0.068;
  function line(text: string, y: number, size: number, tracking: number) {
    const quads = msdfLayout(atlas, text, size);
    const span = (size * atlas.atlas.distanceRange) / atlas.atlas.size;
    quads.forEach((q, i) => {
      const left = x + q.x + i * tracking,
        top = y + q.y;
      for (const corner of [0, 1, 2, 2, 1, 3]) {
        const right = corner & 1,
          bottom = corner & 2;
        stream.push(
          (left + (right ? q.width : 0)) / w,
          (top + (bottom ? q.height : 0)) / h,
          right ? q.u1 : q.u0,
          bottom ? q.v1 : q.v0,
          span,
          10,
        );
      }
    });
  }
  const size = unit * (portrait ? 0.142 : 0.086);
  const baseline = h * (portrait ? 0.176 : 0.481);
  if (portrait) line('A DANCER', baseline, size, -size * 0.045);
  else {
    line('A', baseline - size * 0.82, size, -size * 0.05);
    line('DANCER', baseline, size, -size * 0.05);
  }
  const small = Math.max(10, unit * 0.0105);
  line('STUDY   01', h * (portrait ? 0.09 : 0.125), small, small * 0.18);
  line('FIGURE   /   MOTION', h * (portrait ? 0.913 : 0.865), small, small * 0.15);
  line('A   FOUR   SECOND   LOOP', h * (portrait ? 0.938 : 0.895), small * 0.8, small * 0.12);
  // Two caps on opposite sides of the same baseline need no overlap blend.
  const path = [
    ...loopBlinnTriangulate([
      [
        [0, 0.5],
        [0.16, -0.03],
        [0.5, 0.5],
      ],
    ]),
    ...loopBlinnTriangulate([
      [
        [0.5, 0.5],
        [0.78, 1.03],
        [1, 0.5],
      ],
    ]),
  ];
  for (const v of path)
    stream.push(
      (x + v.position[0] * unit * (portrait ? 0.52 : 0.235)) / w,
      (baseline + size * (0.32 + 0.5 * v.position[1])) / h,
      ...v.klm,
      v.mode,
    );
  return new Float32Array(stream);
}
export function lettering(gpu: Gpu, size: readonly [number, number]) {
  const { width, height } = atlas.atlas;
  const image = texture(gpu, {
    kind: '2d',
    size: [width, height],
    usage: ['copy_dst', 'texture_binding'],
    format: 'rgba8unorm',
  });
  gpu.gpu.queue.writeTexture(
    { texture: image.gpu },
    Uint8Array.from(atob(atlas.rgba), (v) => v.charCodeAt(0)),
    { bytesPerRow: width * 4 },
    [width, height, 1],
  );
  const mesh = geometry(gpu, {
    buffers: [{ data: layout(...size), attributes: { xy: 'float32x2', field: 'float32x4' } }],
  });
  const type = draw(gpu, {
    geometry: mesh,
    shader,
    blend: 'alpha',
    cull: 'none',
    set: { atlas: image, linearSampler: sampler(gpu, { magFilter: 'linear', minFilter: 'linear' }) },
  });
  return {
    type,
    resize(next: readonly [number, number]) {
      mesh.write(layout(...next));
    },
    dispose() {
      type.dispose();
      mesh.destroy();
      image.destroy();
    },
  };
}
