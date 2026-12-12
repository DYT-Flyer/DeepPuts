import type { Metadata } from "next";

export const SITE_URL = "https://www.deepputs.com";
export const SITE_NAME = "DeepPuts";

/** Routes with their own opengraph-image file use that instead of the default here. Titles get " — DeepPuts" added by the root layout, except in social previews. */
export function pageMetadata({ title, description, path, index = true }: {
  title: string; description: string; path: string; index?: boolean;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: SITE_NAME, type: "website", images: ["/opengraph-image"] },
    twitter: { card: "summary_large_image", title, description },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  };
}
