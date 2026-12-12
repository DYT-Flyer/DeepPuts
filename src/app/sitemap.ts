import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";
import { SECTORS } from "@/lib/sectors";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic"; // needs the database, which isn't there at build time

const MIN_SCORE = 5;
/** Newer theses are left out so the sitemap doesn't reveal what free members see locked. */
const MIN_AGE_MS = 30 * 86_400_000;

const getEntries = unstable_cache(async () => {
  const analyses = await prisma.analysis.findMany({
    where: { convictionScore: { gte: MIN_SCORE }, createdAt: { lt: new Date(Date.now() - MIN_AGE_MS) } },
    select: { id: true, affectedTickers: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 40_000, // a sitemap may hold at most 50,000 addresses
  });
  const tickers = new Set<string>();
  for (const a of analyses) {
    for (const t of JSON.parse(a.affectedTickers) as string[]) {
      if (/^[A-Z0-9.\-]+$/.test(t)) tickers.add(t);
    }
  }
  return {
    theses: analyses.map(a => ({ id: a.id, date: a.createdAt.toISOString() })),
    tickers: [...tickers].sort().slice(0, 9_000),
  };
}, ["sitemap"], { revalidate: 3_600 });

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { theses, tickers } = await getEntries();
  return [
    ...["", "/opportunities", "/events", "/popular", "/pricing", "/tos", "/privacy"].map(p => ({ url: SITE_URL + p })),
    ...SECTORS.map(s => ({ url: `${SITE_URL}/sector/${encodeURIComponent(s.toLowerCase())}` })),
    ...tickers.map(t => ({ url: `${SITE_URL}/ticker/${encodeURIComponent(t)}` })),
    ...theses.map(t => ({ url: `${SITE_URL}/opportunity/${t.id}`, lastModified: t.date })),
  ];
}
