'use client';
import { PreviewCanvas } from '../preview-canvas';
const load = () => import('../../../registry/reef/page');
export default function ReefPreview() {
  return <PreviewCanvas slug="reef" loader={load} />;
}
