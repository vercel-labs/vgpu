import { frame, type Gpu, type Target } from 'vgpu';
import { boundBodies, type Vec3 } from '../bodies';
import { BALLS, createCastle } from '../castle';
import { createEngine } from '../physics/engine';
import { engineSupport } from '../physics/module';
import { createCastleScene, type CastleMoment, type CastleSceneOptions } from '../scene';

const STEP = 1 / 60;

/** The castle without a page or workers: one thread, and time that passes a frame at a call. The same every time. */
export async function createStill(gpu: Gpu, output: Target, options: CastleSceneOptions = {}) {
  const castle = createCastle(), all = [...castle.bodies, ...BALLS], engine = await createEngine({ ...engineSupport(), shared: false });
  for (const body of all) engine.add(body);
  engine.settle();
  const scene = await createCastleScene(gpu, output, castle, BALLS, options);
  let time = 0, frames = 0, thrown = 0;
  /** Where everything is, and a good arrangement of the ray tree for it. */
  function publish(arrange: boolean) {
    const poses = engine.poses().slice();
    scene.publish(poses);
    if (arrange) scene.arrange({ boxes: boundBodies(all, poses) });
  }
  publish(true);
  publish(false);
  return {
    castle, engine, scene,
    throwBall(from: Vec3, velocity: Vec3) { engine.launch(castle.bodies.length + (thrown++ % BALLS.length), from, velocity); },
    /** Draw `count` frames, a sixtieth of a second apart. The physics only moves if asked to. */
    async run(count: number, moment: Partial<CastleMoment> & { readonly physics?: boolean } = {}) {
      const { physics = false, ...rest } = moment;
      for (let i = 0; i < count; i++) {
        if (physics) { engine.step(); publish(frames % 15 === 0); }
        time += STEP;
        frame(gpu, (current) => scene.encode(current, { time, delta: STEP, ...rest }));
        if (++frames % 10 === 0) await gpu.settled();
      }
      await gpu.settled();
    },
    dispose: () => scene.dispose(),
  };
}
