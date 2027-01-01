import type { MetadataRoute } from "next";
import { EXAMPLES, SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", ...EXAMPLES.map((e) => `/dashboard/${e.appid}$`)],
        disallow: ["/api/", "/dashboard/"],
      },
      // Link-preview fetchers, so any shared dashboard link shows a card.
      {
        userAgent: ["Twitterbot", "facebookexternalhit", "LinkedInBot", "Slackbot", "Discordbot"],
        allow: "/",
        disallow: "/api/",
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
