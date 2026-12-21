'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="filtered-stripe-mask" createView={createPicture} />;
}

export default Example;
