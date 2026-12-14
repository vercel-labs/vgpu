import { draw, storage, effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createTmaWaveSpectrum } from '../tma-wave-spectrum/tma-wave-spectrum';
import { fftOceanSurfaceUniform } from '../fft-ocean/fft-ocean';
import { createJacobianFoam, jacobianFoamLaceUniform } from '../jacobian-foam/jacobian-foam';
import { microfacetWaterUniform } from '../microfacet-water/microfacet-water';
import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import { createRaymarchedCloudLayer } from '../raymarched-cloud-layer/raymarched-cloud-layer';
import { coastGeology } from './geology';
import { createWettingHistory } from '../wetting-history/wetting-history';
import { basalt } from './basalt';
import terrainShader from './passes/land.wgsl';
import skyShader from './passes/sky.wgsl';
import seaShader from './passes/sea.wgsl';
import rockShader from './passes/rock.wgsl';
import sprayShader from './passes/spray.wgsl';
import gradeShader from './passes/grade.wgsl';

type Vec = [number, number, number];
export const initialView = { yaw: 0, pitch: -8, height: 4.8, depth: 12, windSpeed: 17 };

function lens(size: readonly [number, number], time: number, state: typeof initialView) {
  const yaw = state.yaw * Math.PI / 180;
  const pitch = state.pitch * Math.PI / 180;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const h = Math.cos(pitch);
  const v = Math.sin(pitch);
  const aspect = size[0] / size[1];
  return {
    eye: [0, state.height, 0] as Vec, time,
    forward: [s * h, v, -c * h] as Vec, aspect,
    right: [c, 0, s] as Vec, tanY: aspect < 1 ? 0.71 : 0.46,
    up: [-s * v, h, c * v] as Vec, pad: 0,
  };
}

export async function createRockyCoast(gpu: Gpu, size: readonly [number, number]) {
  const cleanup: (() => void)[] = [];
  function own<T extends { dispose(): void }>(item: T) {
    cleanup.push(() => item.dispose());
    return item;
  }
  function dispose() {
    for (const release of cleanup.splice(0).reverse()) release();
  }
  try {
    let { windSpeed, depth } = initialView;
    const waves = own(await createTmaWaveSpectrum(gpu, { windSpeed, depth, direction: 1.94, swell: 0.67, fetch: 230000, patchSize: 160 }));
    const { ocean } = waves;
    const wet = own(await createWettingHistory(gpu, ocean.texture.size, { channel: 1, filmRate: 0.86, stainRate: 0.056 }));
    const choppy = 1.85;
    const foam = own(await createJacobianFoam(gpu, {
      displacement: ocean.texture, size: 512, patchSize: ocean.patchSize, scale: [-choppy, 1, -choppy],
      threshold: 0.81, softness: 0.09, lifetime: 2.4,
    }));
    const sky = own(await createSkyViewLut(gpu, { sunDirection: [0.39, 0.19, -0.9], altitude: initialView.height }));
    const clouds = own(await createRaymarchedCloudLayer(gpu, { sky, size, coverage: 0.74, seed: 3, renderScale: 2 }));
    const land = target(gpu, { size: [1024, 1024], depth: 'depth32float', format: 'rgba16float', label: 'coast-land' });
    const hdr = target(gpu, { size: [size[0], size[1]], format: 'rgba16float', depth: 'depth32float', label: 'coast-hdr' });
    for (const image of [hdr, land]) cleanup.push(() => (image as Target & { destroy?: () => void }).destroy?.());
    const maps = own(basalt(gpu));
    const geometry = coastGeology();
    const mesh = storage(gpu, geometry.byteLength, 'read');
    cleanup.push(() => (mesh as { destroy?: () => void }).destroy?.());
    mesh.write(geometry);
    const vertices = geometry.length / 8;
    const bake = own(draw(gpu, { shader: terrainShader, label: 'coast-bake', vertices, set: { mesh },
      cull: 'none', depth: { compare: 'greater' } }));
    const weather = own(draw(gpu, { shader: skyShader, vertices: 3, label: 'coast-sky', set: {
      sky: skyViewLutUniform(sky), skyMap: sky.skyView, linear: sky.sampler, cloudMap: clouds.view,
    } }));
    const rocks = own(draw(gpu, {
      shader: rockShader, vertices, cull: 'none', depth: { compare: 'greater' }, label: 'coast-rock',
      set: { mesh, land, gaussian: maps.gaussian, inverse: maps.inverse, repeated: maps.repeatLinear, linear: sky.sampler },
    }));
    const sea = own(draw(gpu, {
      shader: seaShader, vertices: 6 * 320 * 384, cull: 'none', depth: { compare: 'greater' }, label: 'coast-water',
      set: {
        sea: fftOceanSurfaceUniform(ocean, { height: 1, choppy }), field: ocean.texture, repeated: ocean.sampler,
        water: microfacetWaterUniform({ scatterColor: [0.008,0.068,0.076], foamColor: [0.92,0.98,1], roughness: 0.29, crestStrength: 0.45 }),
        lace: jacobianFoamLaceUniform({ windDirection: [-0.36,0.93], cellSize: 0.57 }), land, linear: sky.sampler,
      },
    }));
    const spray = own(draw(gpu, {
      shader: sprayShader, vertices: 6 * 160 * 128, cull: 'none', label: 'coast-spray',
      depth: { compare: 'greater', write: false }, blend: 'alpha',
      set: { land, linear: sky.sampler, field: ocean.texture, repeated: ocean.sampler },
    }));
    const grade = own(effect(gpu, gradeShader, { label: 'coast-grade', set: { hdr } }));
    let fresh = true;
    return {
      images: [land, ocean.texture, clouds.view, hdr],
      dispose,
      encode(frame: Frame, output: Target | Surface, time: number, delta: number, state = initialView) {
        if (output.size[0] !== hdr.size[0] || output.size[1] !== hdr.size[1]) {
          hdr.resize(output.size);
          clouds.resize(output.size);
          weather.set({ cloudMap: clouds.view });
        }
        if (state.windSpeed !== windSpeed || state.depth !== depth) {
          waves.set({ windSpeed: state.windSpeed, depth: state.depth });
          windSpeed = state.windSpeed;
          depth = state.depth;
          foam.reset();
          wet.reset();
        }
        if (fresh) frame.pass({ target: land, clearDepth: 0, clear: [-5, 0, 0, 1] }, pass => pass.draw(bake));
        const camera = lens(output.size, time, state);
        const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
        waves.encode(frame, time + 5);
        wet.encode(frame, ocean.texture, delta);
        foam.encode(frame, delta);
        sky.encode(frame);
        clouds.encode(frame, { time, camera: {
          position: camera.eye, rayForward: camera.forward,
          rayRight: scale(camera.right, camera.aspect * camera.tanY), rayUp: scale(camera.up, camera.tanY),
        } });
        weather.set({ camera });
        rocks.set({ camera, history: wet.texture, period: { size: ocean.patchSize } });
        spray.set({ camera });
        sea.set({ camera, foam: foam.texture });
        frame.pass({ target: hdr, clearDepth: 0 }, pass => {
          pass.draw(weather);
          pass.draw(rocks);
          pass.draw(sea);
          pass.draw(spray);
        });
        frame.pass(output, grade);
        fresh = false;
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
