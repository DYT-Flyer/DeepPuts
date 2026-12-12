import type { PrismaClient } from "@prisma/client";
import pLimit from "p-limit";
import { toYahooSymbol } from "@/lib/yahoo/aggregates";
import { fetchDailyBars, measure, type Bar } from "./history";

/** Theses scored below this aren't really bearish calls, so they aren't tracked. */
export const MIN_TRACKED_SCORE = 5;
export const MAX_TICKERS_PER_THESIS = 4;
const SYMBOLS_PER_RUN = 60;
const REFRESH_MS = 20 * 3_600_000;
/** Stop retrying this long after posting; by then the 30-day price exists or never will. */
const GIVE_UP_MS = 45 * 86_400_000;

/** The AI sometimes lists sector names alongside tickers. */
export function trackedTickers(affectedTickers: string): string[] {
  try {
    const list = JSON.parse(affectedTickers) as string[];
    return [...new Set(list.filter(t => /^[A-Z0-9.\-:]+$/.test(t)))].slice(0, MAX_TICKERS_PER_THESIS);
  } catch {
    return [];
  }
}

/**
 * Saves prices for the track record, a limited number of symbols per call so it
 * can run with every scheduler cycle. Values are recomputed from one price
 * series each time, which keeps them consistent across stock splits.
 */
export async function updatePerformance(db: PrismaClient, now = new Date()): Promise<number> {
  const analyses = await db.analysis.findMany({
    where: { convictionScore: { gte: MIN_TRACKED_SCORE } },
    select: {
      id: true, createdAt: true, affectedTickers: true,
      canonicalEvent: {
        select: {
          assetClass: true,
          pipelineRuns: { where: { status: "success" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
        },
      },
      performance: { select: { ticker: true, entryAt: true, price30d: true, lastUpdated: true } },
    },
    orderBy: [{ convictionScore: "desc" }, { createdAt: "desc" }],
  });

  type Job = { analysisId: string; ticker: string; postedAt: Date };
  const fresh = new Map<string, Job[]>();
  const stale = new Map<string, Job[]>();

  for (const a of analyses) {
    // If a thesis was re-scored, the clock restarts so the new score gets no hindsight
    const rescoredAt = a.canonicalEvent.pipelineRuns[0]?.createdAt;
    const postedAt = rescoredAt && rescoredAt > a.createdAt ? rescoredAt : a.createdAt;

    for (const ticker of trackedTickers(a.affectedTickers)) {
      const saved = a.performance.find(p => p.ticker === ticker);
      const current = saved && !(saved.entryAt && saved.entryAt < postedAt);
      if (current) {
        const gaveUp = saved.lastUpdated.getTime() - postedAt.getTime() > GIVE_UP_MS;
        if (saved.price30d !== null || gaveUp) continue;
        if (now.getTime() - saved.lastUpdated.getTime() < REFRESH_MS) continue;
      }
      const queue = saved ? stale : fresh;
      const symbol = toYahooSymbol(ticker, a.canonicalEvent.assetClass as "stock" | "crypto");
      queue.set(symbol, [...(queue.get(symbol) ?? []), { analysisId: a.id, ticker, postedAt }]);
    }
  }

  const batch = [...fresh, ...stale].slice(0, SYMBOLS_PER_RUN);
  if (batch.length === 0) return 0;

  const earliest = (jobs: Job[]) => new Date(Math.min(...jobs.map(j => j.postedAt.getTime())));
  // SPY starts a week early so weekend entries still have a prior session
  const spyFrom = new Date(earliest(batch.flatMap(([, jobs]) => jobs)).getTime() - 7 * 86_400_000);
  const spy = await fetchDailyBars("SPY", spyFrom, now);
  if (spy.length === 0) throw new Error("No S&P 500 prices available");

  let saved = 0;
  let failures = 0;
  const limit = pLimit(4);
  await Promise.all(batch.map(([symbol, jobs]) => limit(async () => {
    if (failures >= 5) return; // Yahoo is down or rate limiting: try again next cycle
    let bars: Bar[];
    try {
      bars = await fetchDailyBars(symbol, earliest(jobs), now);
    } catch (err) {
      failures++;
      console.warn(`[performance] ${(err as Error).message}`);
      return;
    }
    for (const { analysisId, ticker, postedAt } of jobs) {
      const m = measure(bars, spy, postedAt);
      const data = {
        entryAt: m?.entryAt ?? null,
        pubPrice: m?.entryPrice ?? null,
        price1d: m?.prices[1] ?? null,
        price5d: m?.prices[5] ?? null,
        price30d: m?.prices[30] ?? null,
        spyReturn1d: m?.spyReturns[1] ?? null,
        spyReturn5d: m?.spyReturns[5] ?? null,
        spyReturn30d: m?.spyReturns[30] ?? null,
        lastUpdated: now,
      };
      await db.performanceSnapshot.upsert({
        where: { analysisId_ticker: { analysisId, ticker } },
        create: { analysisId, ticker, ...data },
        update: data,
      });
      saved++;
    }
  })));
  return saved;
}
