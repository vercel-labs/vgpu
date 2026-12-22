'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createView } from './demo/view';

export function Example() {
  return <PageCanvas name="fire-smoke-solver" createView={createView} />;
}

export default Example;
