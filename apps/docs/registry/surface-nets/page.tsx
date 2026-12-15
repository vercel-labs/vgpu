'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSurfaceNetsView } from './demo/picture';

export function Example() {
  return <PageCanvas name="surface-nets" createView={createSurfaceNetsView} />;
}

export default Example;
