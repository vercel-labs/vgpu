'use client';

import type { Gpu } from 'vgpu';

import { PageCanvas } from '../page-support/page-canvas';
import { createFoamView } from './demo/foam-view';

/** The demo's history, then the live view. */
const createView = (gpu: Gpu) => createFoamView(gpu);

/** The page of `jacobian-foam`: its raw output, the foam map in grey over the sea it follows, live. */
export function Example() {
  return <PageCanvas name="jacobian-foam" createView={createView} />;
}

export default Example;
