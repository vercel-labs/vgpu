'use client';

import { PreviewCanvas } from '../preview-canvas';

const loadGarden = () => import('@/registry/distance-field-garden/page');

export default function GardenPreview() {
  return <PreviewCanvas slug="distance-field-garden" loader={loadGarden} />;
}
