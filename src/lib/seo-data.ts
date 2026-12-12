import { cache } from "react";
import prisma from "@/lib/prisma";
import { decodeHtmlEntities } from "@/lib/html-text";

/**
 * Public facts used in titles, descriptions and share images. Never include the
 * thesis text, risks or bull case here: those are for Pro members.
 */
export const getThesisSummary = cache(async (id: string) => {
  const a = await prisma.analysis.findUnique({
    where: { id },
    select: {
      convictionScore: true, affectedTickers: true, sector: true,
      canonicalEvent: { select: { primaryHeadline: true } },
    },
  });
  if (!a) return null;
  return {
    headline: decodeHtmlEntities(a.canonicalEvent.primaryHeadline),
    score: a.convictionScore,
    // The AI sometimes lists sector names alongside tickers
    tickers: (JSON.parse(a.affectedTickers) as string[]).filter(t => /^[A-Z0-9.\-:]+$/.test(t)),
    sector: a.sector,
  };
});

export const countTheses = cache(async (symbol: string): Promise<number> =>
  // Quoted, so AMD doesn't match AMDA in the stored JSON list
  prisma.analysis.count({ where: { affectedTickers: { contains: JSON.stringify(symbol) } } }));

/** "Apple Inc." for AAPL, or null if the SEC list doesn't have it or can't be reached. */
export const getCompanyName = cache(async (symbol: string): Promise<string | null> => {
  try {
    const res = await fetch("https://www.sec.gov/files/company_tickers.json", {
      next: { revalidate: 86_400 },
      headers: { "User-Agent": "DeepPutsApp admin@deepputs.com" },
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return null;
    const list = Object.values(await res.json() as Record<string, { ticker: string; title: string }>);
    const title = list.find(c => c.ticker === symbol)?.title;
    if (!title) return null;
    const name = title.replace(/\s*\/.*$/, "").trim(); // drops suffixes like "/DE/"
    // The SEC writes many names in capitals: "TESLA CORP" -> "Tesla Corp"
    return name === name.toUpperCase() && name.length > 4
      ? name.toLowerCase().replace(/(^|[\s&.-])[a-z]/g, c => c.toUpperCase())
      : name;
  } catch {
    return null;
  }
});
