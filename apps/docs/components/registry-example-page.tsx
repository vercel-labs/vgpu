import Link from "next/link";
import { Button } from "@vercel/geistdocs/components/button";
import {
  CatalogueItemCards,
  CatalogueSection,
  CatalogueSources,
} from "@/components/catalogue-item-sections";
import { CatalogueReadme } from "@/components/catalogue-readme";
import { ExamplePreview } from "@/components/example-preview";
import { ExampleSourceViewer } from "@/components/example-source-viewer";
import type { ExampleCatalogueItem } from "@/lib/catalogue";
import {
  isRegistryCatalogueItem,
  readCatalogueReadme,
  readRegistrySources,
  resolveCatalogueRefs,
} from "@/lib/catalogue-pages";

// The page of an example of the registry (`apps/docs/registry/<slug>/`, kind `example`) at
// `/examples/<slug>`: the layout of a gallery example's page, its live scene at `/preview/<slug>`, the
// primitives it uses, its README and the files it installs. It has no download or prompt actions: those
// read the examples API, which lists the gallery examples only.
export async function RegistryExamplePage({ item }: { item: ExampleCatalogueItem }) {
  const [readme, sources] = await Promise.all([
    readCatalogueReadme(item),
    isRegistryCatalogueItem(item) ? readRegistrySources(item) : [],
  ]);
  const uses = resolveCatalogueRefs(item.uses.map((slug) => ({ kind: "primitive", slug })));

  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pt-12 pb-32 sm:px-6">
      <div className="mb-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">
            {item.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 md:shrink-0">
            <Button asChild size="sm" variant="outline">
              <Link href={`/preview/${item.slug}`}>Open fullscreen</Link>
            </Button>
          </div>
        </div>
        <p className="mt-3 max-w-2xl text-copy-16 text-gray-900">{item.description}</p>
      </div>

      <div className="flex flex-col gap-12">
        <ExamplePreview slug={item.slug} title={item.title} />

        {uses.length > 0 ? (
          <CatalogueSection title="Primitives it uses">
            <CatalogueItemCards items={uses} />
          </CatalogueSection>
        ) : null}

        {readme ? <CatalogueReadme markdown={readme} /> : null}

        <CatalogueSection title="Source">
          <ExampleSourceViewer files={sources} />
        </CatalogueSection>

        {item.meta.sources && item.meta.sources.length > 0 ? (
          <CatalogueSection title="Sources">
            <CatalogueSources sources={item.meta.sources} />
          </CatalogueSection>
        ) : null}
      </div>
    </main>
  );
}
