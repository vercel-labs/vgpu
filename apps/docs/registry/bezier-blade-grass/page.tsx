'use client';
import { PageCanvas } from '../page-support/page-canvas';
import { createGrassView } from './demo/view';
export function Example() {
  return <PageCanvas name="bezier-blade-grass" createView={createGrassView} />;
}
export default Example;
