import { GalleryBrowser } from "@/components/gallery-browser";
import { translations } from "@/geistdocs";
// The same gallery as `/examples`, over the registry primitives in catalogue order.
import { primitiveGalleryItems } from "@/lib/gallery-items";
import { pageOpenGraph, siteUrl } from "@/lib/site";

const title = "Primitives";
const description =
  "Reusable shader techniques from the registry: WGSL functions and the passes that wire them, each following a paper and tested against a CPU reference.";

export const metadata = {
  title,
  description,
  alternates: { canonical: siteUrl("/primitives"), types: { "text/markdown": siteUrl("/primitives.md") } },
  openGraph: pageOpenGraph({ type: "website", title, description, path: "/primitives" }),
};

export const generateStaticParams = () => Object.keys(translations).map((lang) => ({ lang }));

const PrimitivesPage = () => (
  <main className="mx-auto max-w-[1200px] px-4 pb-32 sm:px-6">
    <header className="pt-12 pb-8 sm:pt-16 sm:pb-10">
      <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-copy-16 text-gray-900">{description}</p>
    </header>

    <GalleryBrowser items={primitiveGalleryItems()} />
  </main>
);

export default PrimitivesPage;
