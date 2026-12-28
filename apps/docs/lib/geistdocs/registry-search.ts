import { createSource, type CreateSourceOptions } from "@vercel/geistdocs/source";
import { catalogue } from "../catalogue";
import { catalogueItemHref } from "../catalogue-pages";

// Virtual pages keep registry results in the same ranked, localized index as docs
// without adding them to the docs sidebar, Markdown routes, or Ask AI corpus.
export function createRegistrySearchSource(config: CreateSourceOptions["config"]) {
  return createSource({
    config,
    baseUrl: "/",
    docs: {
      toFumadocsSource: () => ({
        files: [
          { type: "meta", path: "meta.json", data: { title: "Registry" } },
          ...catalogue.map((item) => ({
            type: "page" as const,
            path: `${catalogueItemHref(item).slice(1)}.mdx`,
            data: {
              title: item.title,
              description: item.description,
              // The search tokenizer keeps hyphenated install names intact.
              structuredData: {
                headings: [],
                contents: [{ content: item.slug }],
              },
            },
          })),
        ],
      }),
    },
  });
}
