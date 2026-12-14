import { CatalogueCard } from "@/components/catalogue-card";
import { translations } from "@/geistdocs";
import { catalogueItemsOf } from "@/lib/catalogue";
import { catalogueItemHref } from "@/lib/catalogue-pages";
import { siteUrl } from "@/lib/site";

const title = "Primitives";
const description =
  "Reusable shader techniques from the registry: WGSL functions and the passes that wire them, each following a paper and tested against a CPU reference.";

export const metadata = {
  title,
  description,
  alternates: { canonical: siteUrl("/primitives") },
  openGraph: { type: "website", title, description, url: siteUrl("/primitives") },
};

export const generateStaticParams = () => Object.keys(translations).map((lang) => ({ lang }));

const FIRST_ROW_CARDS = 3;

const PrimitivesPage = () => (
  <main className="mx-auto max-w-[1200px] px-4 pb-32 sm:px-6">
    <header className="pt-12 pb-8 sm:pt-16 sm:pb-10">
      <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-copy-16 text-gray-900">{description}</p>
    </header>

    <div className="grid gap-5 min-[700px]:grid-cols-2 xl:grid-cols-3">
      {catalogueItemsOf("primitive").map((item, index) => (
        <CatalogueCard
          eager={index < FIRST_ROW_CARDS}
          item={{
            kind: item.kind,
            slug: item.slug,
            title: item.title,
            description: item.description,
            category: item.category,
            preview: item.preview.card,
            href: catalogueItemHref(item),
          }}
          key={item.slug}
        />
      ))}
    </div>
  </main>
);

export default PrimitivesPage;
