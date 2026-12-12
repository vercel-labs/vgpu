import { ExamplePreview } from '@/components/example-preview';
import { meta } from '@/registry/wind-meadow/meta';

export const metadata = { title: meta.title, description: meta.description };

export default function MeadowPage() {
  return (
    <main className="mx-auto w-full max-w-[880px] space-y-6 px-4 pt-12 pb-32 sm:px-6">
      <h1 className="text-heading-32 tracking-tighter sm:text-heading-40">{meta.title}</h1>
      <p>{meta.description}</p>
      <ExamplePreview slug={meta.slug} title={meta.title} />
      <p>Drag or use the arrow keys to look around. Scroll or adjust Height to move closer.</p>
      <a className="underline" href={`/preview/${meta.slug}`}>Open fullscreen</a>
    </main>
  );
}
