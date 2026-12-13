'use client';
import { PreviewCanvas } from '../preview-canvas';

const load = () => import('@/registry/wind-meadow/page');

export default function MeadowPreview() {
  return <PreviewCanvas slug="wind-meadow" loader={load} />;
}
