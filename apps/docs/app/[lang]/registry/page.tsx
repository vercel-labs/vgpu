import { GeistSerifRegular } from "geist/font/serif/regular";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { CatalogueCards } from "@/components/catalogue-cards";
import { CopyButton } from "@/components/copy-button";
import { translations } from "@/geistdocs";
import { catalogue, catalogueItemsOf, getCatalogueItem } from "@/lib/catalogue";
import { catalogueItemHref } from "@/lib/catalogue-pages";
import type { PrimitiveSlug } from "@/lib/registry-slugs";
import { pageOpenGraph, siteUrl } from "@/lib/site";
import { RegistrySearch } from "./registry-search";
import { Breakdown } from "./breakdown";

const title = "Registry";
const description =
  "The vgpu registry turns graphics techniques into building blocks. Copy the source or pull a downloadable example to customize it.";
export const metadata = {
  title,
  description,
  alternates: { canonical: siteUrl("/registry"), types: { "text/markdown": siteUrl("/registry.md") } },
  openGraph: pageOpenGraph({ type: "website", title, description, path: "/registry" }),
};
export const generateStaticParams = () => Object.keys(translations).map((lang) => ({ lang }));

// Highlight four techniques per scene, in catalogue order. The detail page lists every dependency.
const features: { slug: string; roles: Partial<Record<PrimitiveSlug, string>> }[] = [
  {
    slug: "honey-pancakes",
    roles: {
      "sph-fluid": "Simulates the flow of honey.",
      "implicit-viscosity": "Thickens the stream so it folds as it lands.",
      "marching-cubes": "Turns the particles into a smooth surface.",
      "thickness-translucency": "Lets light through the thinner edges.",
    },
  },
  {
    slug: "night-street",
    roles: {
      "pcss-shadows": "Softens shadows under the street lamps.",
      "froxel-volumetric-fog": "Scatters light through the mist.",
      "bokeh-gather-dof": "Blurs distant lights behind the kiosk.",
      "pyramid-bloom": "Adds a glow around the neon signs.",
    },
  },
  {
    slug: "realistic-ocean",
    roles: {
      "fft-ocean": "Combines long swells with fine ripples.",
      "jacobian-foam": "Forms whitecaps where waves bunch up.",
      "microfacet-water": "Makes sunlight glint across the waves.",
      "raymarched-cloud-layer": "Builds banks of clouds over the horizon.",
    },
  },
];

function featuredScenes() {
  return features.map(({ slug, roles }) => {
    const scene = getCatalogueItem("example", slug);
    if (!scene?.preview.hero || !scene.loadPage)
      throw new Error(`Missing featured example: ${slug}`);
    const parts = scene.uses
      .filter((id) => roles[id])
      .map((id) => {
        const part = getCatalogueItem("primitive", id);
        if (!part?.preview.card) throw new Error(`Missing primitive preview: ${id}`);
        return {
          title: part.title,
          image: part.preview.card,
          href: catalogueItemHref(part),
          role: roles[id] ?? part.description,
        };
      });
    if (parts.length !== 4) throw new Error(`Expected four featured primitives for ${slug}`);
    return {
      total: scene.uses.length,
      title: scene.title,
      image: scene.preview.hero,
      href: catalogueItemHref(scene)!,
      parts,
    };
  });
}

function Command({ code }: { code: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-300 bg-background-200 py-2 pr-2 pl-4">
      <code className="text-sm">{code}</code>
      <CopyButton code={code} />
    </div>
  );
}

const searchCards = Object.fromEntries(
  catalogue.flatMap((item) => {
    const href = catalogueItemHref(item);
    return href ? [[`${item.kind}:${item.slug}`, { href, image: item.preview.card }]] : [];
  }),
);

export default function RegistryPage() {
  return (
    <main className="mx-auto max-w-[1160px] px-5 pb-32 sm:px-8">
      <header className="pt-14 text-center sm:pt-20">
        <h1
          className={`${GeistSerifRegular.className} text-[clamp(2rem,14vw,8rem)] leading-none tracking-[-0.015em]`}
        >
          vgpu<span className="text-gray-700">/</span>registry
        </h1>
        <p className="mx-auto mt-[clamp(1.75rem,7vw,3.375rem)] max-w-xl text-pretty text-base leading-relaxed text-gray-900 sm:text-lg">
          {description}
        </p>
      </header>
      <RegistrySearch cards={searchCards} />
      <Breakdown scenes={featuredScenes()} />
      <CatalogueCards
        title="Explore examples"
        browseHref="/examples"
        items={catalogueItemsOf("example")
          .filter((item) => item.loadPage && item.uses.length)
          .slice(0, 16)}
      />
      <CatalogueCards
        title="Explore primitives"
        browseHref="/primitives"
        items={catalogueItemsOf("primitive")
          .filter((item) => item.loadPage)
          .slice(0, 16)}
      />
      <section className="mt-20 grid gap-8 border-t border-gray-300 pt-12 md:grid-cols-2 md:gap-14">
        <div>
          <h2 className="text-heading-24 tracking-tight">Onboard your agents</h2>
          <p className="mt-3 max-w-md text-copy-16 text-gray-900">
            Install the vgpu skill, then pull Simple Gradient. Ask your agent to change the colors
            or animate the gradient.
          </p>
          <Link
            href="/docs/get-started/agents"
            className="mt-4 inline-flex items-center gap-1 text-sm hover:underline"
          >
            Agent setup <ArrowUpRight size={15} />
          </Link>
        </div>
        <div className="grid content-start gap-3">
          <Command code="npx skills add vercel-labs/vgpu" />
          <Command code="npx vgpu registry pull example:gradient --out ./gradient" />
        </div>
      </section>
    </main>
  );
}
