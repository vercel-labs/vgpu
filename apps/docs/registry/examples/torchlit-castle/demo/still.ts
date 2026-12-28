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
    /** Let the physics move without drawing it, for the time in which there is nothing to see. */
    skip(steps: number) {
      for (let i = 0; i < steps; i++) engine.step();
      publish(true);
      publish(false);
    },
    /**
     * Draw `count` frames. The physics only moves if asked to: one step of a sixtieth of a second a frame,
     * or as many as `physics` says, and then each frame lasts that much longer.
     */
    async run(count: number, moment: Partial<CastleMoment> & { readonly physics?: boolean | number } = {}) {
      const { physics = false, ...rest } = moment, steps = Number(physics), delta = STEP * Math.max(1, steps);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < steps; k++) engine.step();
        if (steps) publish(frames % 15 === 0);
        time += delta;
        frame(gpu, (current) => scene.encode(current, { time, delta, ...rest }));
        if (++frames % 10 === 0) await gpu.settled();
      }
      await gpu.settled();
    },
    dispose: () => scene.dispose(),
  };
}
