'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createFlockView } from './demo/flock-view';
import { meta } from "./meta";

export function Example() {
  return <PageCanvas name="boids" createView={createFlockView} requiredLimits={meta.thumb.requiredLimits} />;
}

export default Example;
