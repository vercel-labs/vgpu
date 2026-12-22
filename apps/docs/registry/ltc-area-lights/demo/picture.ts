/**
 * What `ltc-area-lights` draws on its page and its card (`studio.wgsl`): silver spheres from smooth to
 * rough on a glossy floor under two rectangle lights, in linear values, into a target the caller
 * presents. The tables are uploaded once when the picture is created.
 */
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import { createLtcTables } from '../ltc-area-lights';
import studioShader from './studio.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface LtcPicture {
  /** Draws the scene at `time` seconds (the lights swing) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number, orbit?: PageOrbitView): void;
  dispose(): void;
}

export async function createLtcPicture(gpu: Gpu): Promise<LtcPicture> {
  const tables = createLtcTables(gpu, { label: 'ltc-area-lights-demo' });
  const view = effect(gpu, studioShader, {
    label: 'ltc-area-lights-studio',
    set: { matrixTable: tables.matrix, amplitudeTable: tables.amplitude, tableSampler: tables.sampler },
  });
  return {
    encode(frame, output, time, orbit = NO_ORBIT) {
      view.set({ studio: { orbit: [orbit.yaw, orbit.pitch, orbit.zoom], size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      tables.dispose();
    },
  };
}
