import type { Metadata } from "next";

export const SITE_URL = "https://whentocut.com";
export const SITE_NAME = "WhenToCut";

/**
 * Example games. Their dashboards are the only ones search engines may index: every
 * other dashboard links to six more, so an open crawl would be endless and would burn
 * through Steam's and SteamSpy's rate limits.
 */
export const EXAMPLES = [
  { appid: 1145360, name: "Hades" },
  { appid: 367520, name: "Hollow Knight" },
  { appid: 413150, name: "Stardew Valley" },
];

/** Title, description, canonical URL and share tags for one public page. */
export function pageMetadata(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      type: "website",
      locale: "en_US",
      images: [{ url: "/og.png", width: 1200, height: 630, alt: "WhenToCut: know when to discount your Steam game" }],
    },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  };
}
