'use client';

import { PreviewCanvas } from '../../preview-canvas';

const loadDancer = () => import('@/registry/a-dancer/page');

export default function DancerPreview() {
  return <PreviewCanvas slug="a-dancer" loader={loadDancer} />;
}
