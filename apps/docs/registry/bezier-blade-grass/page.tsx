'use client';
import { PageCanvas } from '../page-support/page-canvas';
import { meta } from './meta';
import { createGrassView } from './demo/view';
export function Example() {
  return <PageCanvas name={meta.slug} requiredLimits={meta.thumb.requiredLimits} createView={createGrassView} />;
}
export default Example;
