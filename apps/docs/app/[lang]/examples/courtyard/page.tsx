import Link from 'next/link';
import { meta } from '@/registry/courtyard/meta';

export const metadata = { title: meta.title, description: meta.description };

export default function CourtyardPage() {
  return (
    <main className="mx-auto w-full max-w-[1080px] px-4 pt-12 pb-24 sm:px-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h1 className="font-medium! text-heading-32 tracking-tighter">{meta.title}</h1>
        <Link href="/preview/courtyard" className="text-sm underline">
          Open fullscreen
        </Link>
      </div>
      <iframe
        title={meta.title}
        src="/preview/courtyard"
        className="aspect-video min-h-96 w-full rounded-lg border"
      />
      <p className="mt-4 text-gray-900">{meta.description} Drag to orbit and scroll to zoom.</p>
    </main>
  );
}
