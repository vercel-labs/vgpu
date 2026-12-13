'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="moment-shadow-mapping" createView={createPicture} />;
}

export default Example;
