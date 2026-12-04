import type { MetadataRoute } from "next";
import { getPublishedEvents } from "@/lib/events-data";
import { getSiteBaseUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteBaseUrl();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/events`,
      lastModified: now,
      changeFrequency: "hourly",
      priority: 0.95,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/my-tickets`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.6,
    },
  ];

  try {
    const { events } = await getPublishedEvents();
    const eventRoutes: MetadataRoute.Sitemap = events.map((ev) => ({
      url: `${baseUrl}/events/${encodeURIComponent(ev.slug || ev.id)}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: ev.promo > 0 ? 0.9 : 0.8,
    }));
    return [...staticRoutes, ...eventRoutes];
  } catch {
    return staticRoutes;
  }
}
