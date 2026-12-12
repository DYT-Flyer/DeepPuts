import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";
import { decodeHtmlEntities } from "@/lib/html-text";
import { HORIZONS, percentChange, type Horizon } from "./history";
import { MIN_TRACKED_SCORE, trackedTickers } from "./update";

/** Average across the thesis's stocks, so each thesis counts once. */
export interface Outcome { stock: number; spy: number }

export interface TrackedThesis {
  id: string;
  headline: string;
  score: number;
  tickers: string[];
  postedAt: string;
  outcomes: Record<Horizon, Outcome | null>;
}

export interface HorizonStats {
  count: number;
  fellPct: number;
  beatMarketPct: number;
  median: number;
  average: number;
  spyAverage: number;
}

export const SCORE_BANDS = [
  { label: "9–10", min: 9, max: 10 },
  { label: "7–8", min: 7, max: 8 },
  { label: "5–6", min: 5, max: 6 },
] as const;

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

export function summarize(outcomes: Outcome[]): HorizonStats | null {
  if (outcomes.length === 0) return null;
  const sorted = outcomes.map(o => o.stock).sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return {
    count: outcomes.length,
    fellPct: (outcomes.filter(o => o.stock < 0).length / outcomes.length) * 100,
    beatMarketPct: (outcomes.filter(o => o.stock < o.spy).length / outcomes.length) * 100,
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    average: mean(sorted),
    spyAverage: mean(outcomes.map(o => o.spy)),
  };
}

export const getTrackRecord = unstable_cache(
  async (): Promise<{ theses: TrackedThesis[]; total: number; checked: number; noPrice: number }> => {
    const analyses = await prisma.analysis.findMany({
      where: { convictionScore: { gte: MIN_TRACKED_SCORE } },
      select: {
        id: true, convictionScore: true, affectedTickers: true, createdAt: true,
        canonicalEvent: { select: { primaryHeadline: true } },
        performance: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const theses: TrackedThesis[] = [];
    let total = 0, checked = 0, noPrice = 0;
    for (const a of analyses) {
      const tickers = trackedTickers(a.affectedTickers);
      if (tickers.length === 0) continue; // names no stock, so there is nothing to measure
      total++;
      const rows = a.performance.filter(p => tickers.includes(p.ticker));
      if (rows.length < tickers.length) continue;
      checked++;
      const priced = rows.filter(p => p.pubPrice !== null);
      if (priced.length === 0) { noPrice++; continue; }

      const outcomes = {} as TrackedThesis["outcomes"];
      for (const days of HORIZONS) {
        const results = priced.flatMap(p => {
          const price = { 1: p.price1d, 5: p.price5d, 30: p.price30d }[days];
          const spy = { 1: p.spyReturn1d, 5: p.spyReturn5d, 30: p.spyReturn30d }[days];
          return price === null || spy === null ? [] : [{ stock: percentChange(p.pubPrice!, price), spy }];
        });
        outcomes[days] = results.length
          ? { stock: mean(results.map(r => r.stock)), spy: mean(results.map(r => r.spy)) }
          : null;
      }
      theses.push({
        id: a.id,
        headline: decodeHtmlEntities(a.canonicalEvent.primaryHeadline),
        score: a.convictionScore,
        tickers: priced.map(p => p.ticker),
        postedAt: a.createdAt.toISOString(),
        outcomes,
      });
    }
    return { theses, total, checked, noPrice };
  },
  ["track-record"],
  { revalidate: 600 },
);
