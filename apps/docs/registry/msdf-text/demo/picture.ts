import { msdfAtlasTexture } from '../atlas-texture';
import data from '../atlas.json';
import { msdfLayout } from '../msdf-text';
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import studyShader from './study.wgsl';

export const TIME = 0;

export interface StudyPicture {
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export function createStudyPicture(gpu: Gpu): StudyPicture {
  const resources = msdfAtlasTexture(gpu, data);
  const q = msdfLayout(data, 'A', 1)[0];
  const view = effect(gpu, studyShader, { set: resources, label: 'msdf-text-study' });
  return {
    encode(frame, output, time) {
      view.set({
        study: {
          size: [output.size[0], output.size[1]],
          time,
          span: data.atlas.distanceRange / data.atlas.size,
          bounds: [q.x, q.y, q.width, q.height],
          uv: [q.u0, q.v0, q.u1, q.v1],
        },
      });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      resources.atlas.destroy();
    },
  };
}
