'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createFlockView } from './demo/flock-view';

export function Example() {
  return <PageCanvas name="boids" createView={createFlockView} />;
}

export default Example;
