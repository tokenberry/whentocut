import type { MetadataRoute } from "next";
import { EXAMPLES, SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/steam-sale-dates", "/steam-discount-rules", "/steam-discount-backtest", ...EXAMPLES.map((e) => `/dashboard/${e.appid}`)].map(
    (path) => ({ url: `${SITE_URL}${path}` }),
  );
}
