'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="depth-normal-edge-lines" createView={createPicture} />;
}

export default Example;
