'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="warm-cool-tone-shading" createView={createPicture} />;
}

export default Example;
