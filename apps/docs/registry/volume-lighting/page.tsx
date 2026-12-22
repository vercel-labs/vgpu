'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createView } from './demo/view';

export function Example() {
  return <PageCanvas name="volume-lighting" createView={createView} />;
}

export default Example;
