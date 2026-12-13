'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `sh-irradiance`: a turning studio environment and spheres lit only by its nine coefficients. */
export function Example() {
  return <PageCanvas name="sh-irradiance" createView={createSpheresView} />;
}

export default Example;
