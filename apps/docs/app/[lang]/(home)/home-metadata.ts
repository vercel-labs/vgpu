import type { Metadata } from "next";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  siteOgImage,
  siteUrl,
} from "@/lib/site";

const title = SITE_NAME;
const description = SITE_DESCRIPTION;

export const homeMetadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: siteUrl("/") },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title,
    description,
    url: siteUrl("/"),
    images: [siteOgImage()],
  },
};
