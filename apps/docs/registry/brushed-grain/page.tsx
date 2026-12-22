'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createGrainView } from './demo/picture';

export function Example() {
  return <PageCanvas name="brushed-grain" createView={createGrainView} />;
}

export default Example;
