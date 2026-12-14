import type { MetadataRoute } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { jobs, simulations } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const [sims, roles] = await Promise.all([
    db.select({ slug: simulations.slug, updatedAt: simulations.updatedAt }).from(simulations).where(eq(simulations.status, "PUBLISHED")),
    db.select({ id: jobs.id, updatedAt: jobs.updatedAt }).from(jobs).where(eq(jobs.status, "OPEN")),
  ]);
  return [
    ...["", "/simulations", "/jobs", "/pricing", "/for-companies", "/help", "/privacy", "/terms"].map((p) => ({ url: `${base}${p}` })),
    ...sims.map((s) => ({ url: `${base}/simulations/${s.slug}`, lastModified: s.updatedAt })),
    ...roles.map((j) => ({ url: `${base}/jobs/${j.id}`, lastModified: j.updatedAt })),
  ];
}
