'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createStudyView } from './demo/study-view';

export function Example() {
  return <PageCanvas name="msdf-text" createView={createStudyView} />;
}

export default Example;
