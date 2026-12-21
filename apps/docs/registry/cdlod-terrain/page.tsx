'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCdlodView } from './demo/picture';

export function Example() {
  return <PageCanvas name="cdlod-terrain" createView={createCdlodView} />;
}

export default Example;
