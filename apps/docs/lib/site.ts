export const PRODUCTION_SITE_ORIGIN = "https://vgpu.sh" as const;
export const CANARY_SITE_ORIGIN = "https://canary.vgpu.sh" as const;

type SiteEnv = Readonly<Record<string, string | undefined>>;

/**
 * `canary.vgpu.sh` is the Vercel branch domain for `canary` preview deployments. Those builds
 * describe unreleased APIs, so they link to themselves and stay out of search indexes. Every other
 * build, including PR previews, keeps the permanent apex origin.
 */
export function isCanarySiteEnv(env: SiteEnv): boolean {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "canary";
}

export function resolveSiteOrigin(env: SiteEnv): string {
  return isCanarySiteEnv(env) ? CANARY_SITE_ORIGIN : PRODUCTION_SITE_ORIGIN;
}

export const IS_CANARY_SITE = isCanarySiteEnv(process.env);
export const SITE_ORIGIN = resolveSiteOrigin(process.env);
export const SITE_NAME = "vgpu" as const;
export const SITE_DESCRIPTION = "The WebGPU library, designed for agents." as const;
export const SITE_OG_IMAGE_PATH = "/hero/og.webp" as const;
export const SITE_OG_IMAGE_ALT = "vgpu — the WebGPU library designed for agents" as const;
export const SITE_IDENTITY_URLS = [
  "https://github.com/vercel-labs/vgpu",
  "https://www.npmjs.com/package/vgpu",
] as const;

export function siteUrl(path = "/"): string {
  return new URL(path, SITE_ORIGIN).toString();
}

/** The site-wide share card, with the dimensions crawlers need to lay it out before fetching it. */
export function siteOgImage() {
  return { url: siteUrl(SITE_OG_IMAGE_PATH), width: 1200, height: 630, alt: SITE_OG_IMAGE_ALT };
}

type PageOpenGraphInput = {
  type: "website" | "article";
  title?: string;
  description?: string;
  /** Site-relative path of the page, made absolute against the site origin. */
  path: string;
  /** Site-relative path of a page-specific image; the site share card when omitted. */
  image?: string;
};

/**
 * Open Graph for a page. Next.js replaces the layout's `openGraph` wholesale when a page sets its
 * own, so a page that only passes title, description and url ships with no image and no site name
 * (and its Twitter card falls back to `summary`). Every page builds its `openGraph` here instead.
 */
export function pageOpenGraph({ type, title, description, path, image }: PageOpenGraphInput) {
  return {
    type,
    siteName: SITE_NAME,
    title,
    description,
    url: siteUrl(path),
    images: [image ? siteUrl(image) : siteOgImage()],
  };
}

export function localizedSitePath(path: string, lang: string): string {
  return lang === "en" ? path : `/${lang}${path}`;
}

export function localizedSiteUrl(path: string, lang: string): string {
  return siteUrl(localizedSitePath(path, lang));
}

export const homepageDiscoveryLinkHeader = [
  `<${siteUrl("/index.md")}>; rel="alternate"; type="text/markdown"`,
  `<${siteUrl("/llms.txt")}>; rel="describedby"; type="text/markdown"`,
  `<${siteUrl("/sitemap.xml")}>; rel="sitemap"; type="application/xml"`,
  `<${siteUrl("/openapi.json")}>; rel="service-desc"; type="application/json"`,
  `<${siteUrl("/.well-known/api-catalog")}>; rel="api-catalog"; type="application/linkset+json"`,
].join(", ");

export const homepageLinkHeader = `<${siteUrl("/")}>; rel="canonical", ${homepageDiscoveryLinkHeader}`;
