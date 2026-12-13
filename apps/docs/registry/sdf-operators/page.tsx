'use client';
import { PageCanvas } from '../page-support/page-canvas';
import { createView } from './demo/picture';

export function Example() {
  return <PageCanvas name="sdf-operators" createView={createView} />;
}
export default Example;
