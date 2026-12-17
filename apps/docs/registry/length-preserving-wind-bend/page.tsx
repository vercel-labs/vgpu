'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="length-preserving-wind-bend" createView={createPicture} />;
}
export default Example;
