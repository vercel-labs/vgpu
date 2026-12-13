import { target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { TIME, createStudyPicture } from './picture';

export const STUDY_VIEW_TIME = TIME;

export interface StudyView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createStudyView(gpu: Gpu, output: Target | Surface): Promise<StudyView> {
  const [width, height] = output.size;
  const linear = target(gpu, {
    size: [width, height],
    format: 'rgba16float',
    label: 'dual-quaternion-skinning-linear',
  });
  const picture = createStudyPicture(gpu);
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      // The canvas resizes itself before the frame; the linear target follows it.
      if (linear.size[0] !== size[0] || linear.size[1] !== size[1]) linear.resize(size);
      picture.encode(frame, linear, time);
      present.encode(frame, current, linear);
    },
    dispose() {
      present.dispose();
      picture.dispose();
      releaseTarget(linear);
    },
  };
}
