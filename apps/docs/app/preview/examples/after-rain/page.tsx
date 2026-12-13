'use client';

import { PreviewCanvas } from '../../preview-canvas';

const loadRain = () => import('@/registry/after-rain/page');

export default function RainPreview() {
  return <PreviewCanvas slug="after-rain" loader={loadRain} />;
}
