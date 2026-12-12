import { CatalogueCard } from "@/components/catalogue-card";
import { catalogueCardOf } from "@/components/catalogue-item-sections";
import { ExampleCard } from "@/components/example-card";
import { translations } from "@/geistdocs";
// TGEIST-09: the data source ported by TGEIST-07 (`lib/examples-metadata.ts`)
// is unmodified -- this page only decides how it is painted. The order is
// `examplesNewestFirst`, so the latest examples lead the gallery.
import { examplesNewestFirst } from "@/lib/examples-metadata";
import { registryExamplesWithPages } from "@/lib/examples-page-tree";
import { siteUrl } from "@/lib/site";

const title = "Examples";
const description =
  "Fullscreen shaders, compute pipelines, raw WebGPU interop, and read-only source files compiled directly by this docs app.";

export const metadata = {
  title,
  description,
  alternates: { canonical: siteUrl("/examples") },
  openGraph: { type: "website", title, description, url: siteUrl("/examples") },
};

export const generateStaticParams = () => Object.keys(translations).map((lang) => ({ lang }));

// The first row is above the fold at every breakpoint, so it loads eagerly;
// the rest of the gallery stays lazy.
const FIRST_ROW_CARDS = 3;

const ExamplesPage = () => (
  <main className="mx-auto max-w-[1200px] px-4 pb-32 sm:px-6">
    <header className="pt-12 pb-8 sm:pt-16 sm:pb-10">
      <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-copy-16 text-gray-900">{description}</p>
    </header>

    {/* geistdocs' theme lowers Tailwind's `sm` to 401px, where two card
        columns don't fit; use an explicit 700px breakpoint instead. */}
    <div className="grid gap-5 min-[700px]:grid-cols-2 xl:grid-cols-3">
      {/* Registry examples lead: they are the newest, and are not in the examples API's list. */}
      {registryExamplesWithPages().map((item, index) => (
        <CatalogueCard eager={index < FIRST_ROW_CARDS} item={catalogueCardOf(item)} key={item.slug} />
      ))}
      {examplesNewestFirst.map((example, index) => (
        <ExampleCard
          eager={index + registryExamplesWithPages().length < FIRST_ROW_CARDS}
          example={example}
          key={example.slug}
        />
      ))}
    </div>
  </main>
);

export default ExamplesPage;
