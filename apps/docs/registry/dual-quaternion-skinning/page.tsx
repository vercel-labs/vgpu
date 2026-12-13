'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createStudyView } from './demo/study-view';

export function Example() {
  return <PageCanvas name="dual-quaternion-skinning" createView={createStudyView} />;
}

export default Example;
