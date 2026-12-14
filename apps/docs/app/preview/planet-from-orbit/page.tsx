'use client';
import { PreviewCanvas } from '../preview-canvas';
const load = () => import('@/registry/planet-from-orbit/page');
export default function OrbitPreview() {
  return <PreviewCanvas slug="planet-from-orbit" loader={load} />;
}
