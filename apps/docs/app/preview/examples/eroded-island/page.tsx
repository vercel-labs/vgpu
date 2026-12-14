'use client';

import { PreviewCanvas } from '../../preview-canvas';

const loadIsland = () => import('@/registry/eroded-island/page');

export default function IslandPreview() {
  return <PreviewCanvas slug="eroded-island" loader={loadIsland} />;
}
