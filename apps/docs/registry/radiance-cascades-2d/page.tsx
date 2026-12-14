'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="radiance-cascades-2d" createView={createPicture} />;
}

export default Example;
