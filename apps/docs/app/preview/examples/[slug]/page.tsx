import { notFound } from 'next/navigation';
import { isRegistryExamplePageName, registryExamplePageNames } from '@/lib/registry-example-pages';
import { RegistryExampleCanvas } from './registry-example-canvas';

/**
 * The live page of a registry example, framed by `/examples/<slug>`. A route of its own, like
 * `/preview/primitives/<name>`: sharing `/preview/[slug]` with the gallery examples would put the
 * registry scenes' modules into the gallery's shared preview host chunk (`check:example-bundles`).
 */
interface PreviewPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return registryExamplePageNames.map((slug) => ({ slug }));
}

export default async function RegistryExamplePreviewPage({ params }: PreviewPageProps) {
  const { slug } = await params;
  if (!isRegistryExamplePageName(slug)) notFound();
  return <RegistryExampleCanvas slug={slug} />;
}
