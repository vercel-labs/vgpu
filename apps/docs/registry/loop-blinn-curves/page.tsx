'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createStudyView } from './demo/study-view';

export function Example() {
  return <PageCanvas name="loop-blinn-curves" createView={createStudyView} />;
}

export default Example;
