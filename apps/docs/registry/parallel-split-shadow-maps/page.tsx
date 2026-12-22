'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="parallel-split-shadow-maps" createView={createPicture} />;
}
export default Example;
