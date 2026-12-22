import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import studyShader from './study.wgsl';

export const TIME = 0;

export interface StudyPicture {
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export function createStudyPicture(gpu: Gpu): StudyPicture {
  const view = effect(gpu, studyShader, { label: 'dual-quaternion-skinning-study' });
  return {
    encode(frame, output, time) {
      view.set({ study: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
