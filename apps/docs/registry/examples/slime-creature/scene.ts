import { pegAO } from './peg-ao';
import {
  compute,
  draw,
  effect,
  storage,
  target,
  type Frame,
  type Gpu,
  type Surface,
  type Target,
} from 'vgpu';
import { createMarchingCubes } from '../../marching-cubes/marching-cubes';
import { Slime, posts } from './motion';
import clearFlux from './clear.wgsl';
import sun from './sun.wgsl';
import body from './body.wgsl';
import tabletop from './table.wgsl';
import placement from './faces.wgsl';
import finish from './resolve.wgsl';
const grid = [129, 37, 101] as const;
const cell = 0.16;
export function scale(w: number, h: number) {
  return Math.min(w / 16.5, h / 8.6);
}
// Compact cubic kernels, centred at grid (64,4,50) for world origin.
function deposit(s: Slime, data: Float32Array) {
  data.fill(0);
  for (const p of s.drops) {
    const cx = p.x / cell + 64,
      cy = p.y / cell + 4,
      cz = p.z / cell + 50;
    for (let z = Math.max(0, Math.ceil(cz - 7)); z <= Math.min(100, cz + 7); z++)
      for (let y = Math.max(0, Math.ceil(cy - 7)); y <= Math.min(36, cy + 7); y++) {
        const a = 38 - (y - cy) ** 2 - (z - cz) ** 2;
        if (a <= 0) continue;
        for (let x = Math.max(0, Math.ceil(cx - 7)); x <= Math.min(128, cx + 7); x++) {
          const b = (a - (x - cx) ** 2) / 38;
          if (b <= 0) continue;
          const i = x + 129 * (y + 37 * z);
          data[i] = data[i]! + b * b * b;
        }
      }
  }
}
// The unattended preview changes only the pointer goal. Live input takes
// ownership on the first interaction; the feet still have to find purchase.
export function previewGoal(s: Slime, seconds: number) {
  const tick = Math.floor(seconds * 30 + 1e-6) % 420;
  const pegX = posts[0][0];
  s.x = tick < 15 ? 0 : tick < 115 ? pegX + 2 : tick < 230 ? pegX - 2 : tick < 330 ? -5 : 0;
  s.z = tick < 15 ? 0 : tick < 115 ? -3.6 : tick < 230 ? 3.6 : 0;
}
export async function createSlimeCreature(gpu: Gpu, output: Target | Surface) {
  const slime = new Slime();
  // Settle the same lattice for the live view, reset and both previews.
  function reset() {
    slime.reset();
    for (let i = 0; i < 30; i++) slime.advance(1 / 30);
  }
  reset();
  const data = new Float32Array(grid[0] * grid[1] * grid[2]);
  const mesh = await createMarchingCubes(gpu, { size: grid, isoLevel: 1.68 });
  const cleanup = [() => mesh.dispose()];
  function dispose() {
    while (cleanup.length) cleanup.pop()!();
  }
  try {
    const occlusion = storage(gpu, pegAO.byteLength);
    occlusion.write(pegAO);
    const bubbles = new Float32Array(64);
    const air = storage(gpu, bubbles.byteLength);
    const field = storage(gpu, data.byteLength, 'read-write');
    const flux = storage(gpu, 256 * 200 * 4, 'read-write');
    const faces = storage(gpu, 32, 'read-write');
    const table = target(gpu, { size: output.size, format: 'rgba16float' });
    const gel = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
    for (const r of [occlusion, air, field, flux, faces, table, gel])
      cleanup.push(() => (r as { destroy?: () => void }).destroy?.());
    const clear = compute(gpu, clearFlux, { set: { flux } });
    cleanup.push(() => clear.dispose());
    const focus = compute(gpu, sun, { set: { flux, field } });
    cleanup.push(() => focus.dispose());
    const ground = effect(gpu, tabletop);
    cleanup.push(() => ground.dispose());
    const skin = draw(gpu, {
      shader: body,
      set: { vertices: mesh.vertices, field, air },
      depth: { compare: 'less', write: true },
    });
    cleanup.push(() => skin.dispose());
    const locate = compute(gpu, placement, { set: { faces } });
    cleanup.push(() => locate.dispose());
    const resolve = effect(gpu, finish);
    cleanup.push(() => resolve.dispose());
    await Promise.all([skin.compile(gel), clear.compile(), focus.compile(), locate.compile()]);
    return {
      slime,
      reset,
      dispose,
      encode(f: Frame, out: Target | Surface, dt: number) {
        slime.advance(dt);
        const [w, h] = out.size;
        if (w !== gel.size[0] || h !== gel.size[1]) {
          table.resize(out.size);
          gel.resize(out.size);
        }
        for (let i = 0; i < 16; i++) {
          const p = slime.drops[(17 + i * 43) % slime.drops.length]!;
          bubbles.set([p.x, p.y, p.z, 0.092 + 0.029 * (i % 4)], 4 * i);
        }
        air.write(bubbles);
        deposit(slime, data);
        field.write(data);
        mesh.encode(f, field);
        const groups = slime.creatures();
        function face(i: number) {
          const g = groups[i];
          return g
            ? ([g.x, g.y, g.z, Math.cbrt(g.n / slime.drops.length)] as const)
            : ([0, 0, 0, 0] as const);
        }
        const view = {
          size: [w, h] as const,
          scale: scale(w, h),
          first: face(0),
          second: face(1),
          eyes: slime.drive.eyes,
          otherLid: slime.drive.otherLid,
        };
        f.computePass((pass) => {
          pass.dispatch(clear, 400);
          pass.dispatch(focus, 32, 25);
        });
        ground.set({ view, field, occlusion, flux });
        f.pass(table, ground);
        skin.set({ view, table });
        f.pass({ target: gel, clear: [0, 0, 0, 0] }, (p) => p.draw(skin, { indirect: mesh.indirect }));
        locate.set({ view, gel });
        f.computePass((pass) => pass.dispatch(locate, 2));
        resolve.set({ view, gel, table, faces });
        f.pass(out, resolve);
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
