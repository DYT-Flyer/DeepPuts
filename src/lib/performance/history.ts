/**
 * Price maths for the public track record. Kept free of database access so the
 * rules that decide "did this thesis work?" are easy to test.
 */

const DAY_MS = 86_400_000;
const SESSION_MS = 6.5 * 3_600_000;
/** How far past a target date to look for a trading day before giving up. */
const MAX_GAP_DAYS = 7;

export const HORIZONS = [1, 5, 30] as const;
export type Horizon = (typeof HORIZONS)[number];

/** `t` is when the session opened (ms), `c` its closing price. */
export interface Bar { t: number; c: number }

export interface Measurement {
  entryAt: Date;
  entryPrice: number;
  prices: Record<Horizon, number | null>;
  spyReturns: Record<Horizon, number | null>;
}

/** Thrown when Yahoo can't be reached, as opposed to having no data for a symbol. */
export class PriceSourceError extends Error {}

/** Daily bars since `from`, or [] if Yahoo doesn't know the symbol. */
export async function fetchDailyBars(symbol: string, from: Date, now = new Date()): Promise<Bar[]> {
  const period1 = Math.floor(from.getTime() / 1000) - 86_400;
  const period2 = Math.floor(now.getTime() / 1000);
  let res: Response;
  try {
    res = await fetch(
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d`,
      { signal: AbortSignal.timeout(15_000), cache: "no-store" },
    );
  } catch (err) {
    throw new PriceSourceError(`Yahoo request failed for ${symbol}: ${(err as Error).message}`);
  }
  // 404 = unknown or delisted symbol, 400/422 = no data in this range
  if ([400, 404, 422].includes(res.status)) return [];
  if (!res.ok) throw new PriceSourceError(`Yahoo returned ${res.status} for ${symbol}`);
  return parseBars(await res.json(), now);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseBars(json: any, now: Date): Bar[] {
  const result = json?.chart?.result?.[0];
  const times: number[] = result?.timestamp ?? [];
  const closes: (number | null)[] = result?.indicators?.quote?.[0]?.close ?? [];
  const isCrypto = result?.meta?.instrumentType === "CRYPTOCURRENCY";
  const sessionStart = (result?.meta?.currentTradingPeriod?.regular?.start ?? Infinity) * 1000;

  return times
    .map((t, i) => ({ t: t * 1000, c: closes[i] }))
    .filter((b): b is Bar => typeof b.c === "number" && b.c > 0)
    // Drop the unfinished session: its "close" is only the latest price
    .filter(b => b.t <= sessionStart && b.t + (isCrypto ? DAY_MS : SESSION_MS) <= now.getTime());
}

function firstBarFrom(bars: Bar[], time: number): Bar | null {
  const bar = bars.find(b => b.t >= time);
  return bar && bar.t - time <= MAX_GAP_DAYS * DAY_MS ? bar : null;
}

function lastBarUpTo(bars: Bar[], time: number): Bar | null {
  let found: Bar | null = null;
  for (const b of bars) {
    if (b.t > time) break;
    found = b;
  }
  return found && time - found.t <= MAX_GAP_DAYS * DAY_MS ? found : null;
}

export function percentChange(from: number, to: number): number {
  return ((to - from) / from) * 100;
}

/**
 * Entry is the close of the first session that opens after the thesis was
 * posted, so no move that happened before anyone could read it is counted.
 */
export function measure(bars: Bar[], spy: Bar[], postedAt: Date): Measurement | null {
  const entry = firstBarFrom(bars, postedAt.getTime());
  if (!entry) return null;
  const spyEntry = lastBarUpTo(spy, entry.t);

  const prices = {} as Measurement["prices"];
  const spyReturns = {} as Measurement["spyReturns"];
  for (const days of HORIZONS) {
    // An hour of slack absorbs daylight-saving changes in session open times
    const bar = firstBarFrom(bars, entry.t + days * DAY_MS - 3_600_000);
    const spyBar = bar && lastBarUpTo(spy, bar.t);
    prices[days] = bar?.c ?? null;
    spyReturns[days] = spyBar && spyEntry ? percentChange(spyEntry.c, spyBar.c) : null;
  }
  return { entryAt: new Date(entry.t), entryPrice: entry.c, prices, spyReturns };
}
