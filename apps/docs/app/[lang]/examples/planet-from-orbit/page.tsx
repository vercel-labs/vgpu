import Link from 'next/link';
import { ExamplePreview } from '@/components/example-preview';
import { meta } from '@/registry/planet-from-orbit/meta';
export const metadata = { title: meta.title, description: meta.description };
export default function OrbitPage() {
  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pt-12 pb-32 sm:px-6">
      <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">{meta.title}</h1>
      <p className="my-4 text-copy-16 text-gray-900">{meta.description}</p>
      <ExamplePreview slug={meta.slug} title={meta.title} />
      <Link className="mt-4 inline-block underline" href={`/preview/${meta.slug}`}>
        Open fullscreen
      </Link>
    </main>
  );
}
