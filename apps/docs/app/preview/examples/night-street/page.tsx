'use client';

import { PreviewCanvas } from '../../preview-canvas';

const loadNightStreet = () => import('@/registry/night-street/page');

export default function NightStreetPreview() {
  return <PreviewCanvas slug="night-street" loader={loadNightStreet} />;
}
