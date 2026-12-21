import { GalleryBrowser } from "@/components/gallery-browser";
import { translations } from "@/geistdocs";
// The list comes from the catalogue (`lib/catalogue.ts`): the registry examples with a page, then the
// gallery examples newest first (`examplesNewestFirst`). The primitives have their own gallery at
// `/primitives`. The search and filters run on the client over this static data; every picture is a
// committed preview.
import { exampleGalleryItems } from "@/lib/gallery-items";
import { pageOpenGraph, siteUrl } from "@/lib/site";

const title = "Examples";
const description =
  "Fullscreen shaders, compute pipelines, raw WebGPU interop, and read-only source files compiled directly by this docs app.";

export const metadata = {
  title,
  description,
  alternates: { canonical: siteUrl("/examples"), types: { "text/markdown": siteUrl("/examples.md") } },
  openGraph: pageOpenGraph({ type: "website", title, description, path: "/examples" }),
};

export const generateStaticParams = () => Object.keys(translations).map((lang) => ({ lang }));

const ExamplesPage = () => (
  <main className="mx-auto max-w-[1200px] px-4 pb-32 sm:px-6">
    <header className="pt-12 pb-8 sm:pt-16 sm:pb-10">
      <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-copy-16 text-gray-900">{description}</p>
    </header>

    <GalleryBrowser items={exampleGalleryItems()} />
  </main>
);

export default ExamplesPage;
