'use client';
import { PageCanvas } from '../page-support/page-canvas';
import { createLeafView } from './demo/view';
export function Example() {
  return <PageCanvas name="thickness-translucency" createView={createLeafView} />;
}
export default Example;
