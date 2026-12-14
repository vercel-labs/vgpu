'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="block-cloud-layer" createView={createPicture} />;
}
export default Example;
