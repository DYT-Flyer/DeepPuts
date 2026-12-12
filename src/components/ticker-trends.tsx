"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { TickerPerformance } from "@/app/api/opportunity/[id]/performance/route";

// The performance APIs return prices for at most this many tickers
const MAX_TICKERS = 4;

interface Props {
  tickers: string[];
  /** Analysed events: prices are looked up by opportunity */
  opportunityId?: string;
  /** Raw events: prices are looked up by ticker and publish date */
  pubDate?: string;
  assetClass?: string;
}

/** One row per stock: ticker, price when the article came out, price now, % change. */
export function TickerTrends({ tickers, opportunityId, pubDate, assetClass }: Props) {
  const [perf, setPerf] = useState<Record<string, TickerPerformance>>({});
  const [loading, setLoading] = useState(true);

  const shown = [...new Set(tickers)].slice(0, MAX_TICKERS);
  const hiddenCount = new Set(tickers).size - shown.length;
  const tickerKey = shown.join(",");

  useEffect(() => {
    if (!tickerKey || (!opportunityId && !pubDate)) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setPerf({});

    const url = opportunityId
      ? `/api/opportunity/${opportunityId}/performance`
      : `/api/performance?tickers=${encodeURIComponent(tickerKey)}&pubDate=${encodeURIComponent(pubDate!)}${assetClass ? `&assetClass=${assetClass}` : ""}`;

    fetch(url)
      .then(res => (res.ok ? res.json() : []))
      .then((data: TickerPerformance[]) => {
        if (!cancelled) setPerf(Object.fromEntries(data.map(p => [p.ticker, p])));
      })
      .catch(() => {}) // rows fall back to "No price data"
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [opportunityId, tickerKey, pubDate, assetClass]);

  if (shown.length === 0) return null;

  return (
    <div className="mt-3">
      <p className="mb-1.5" style={{ color: "var(--text-3)", fontSize: "11px" }}>
        Price since article <span style={{ opacity: 0.75 }}>(green = fell)</span>
      </p>
      <div className="grid gap-x-6 gap-y-1" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))" }}>
        {shown.map(t => <TrendRow key={t} ticker={t} perf={perf[t]} loading={loading} />)}
      </div>
      {hiddenCount > 0 && (
        <p className="mt-1" style={{ color: "var(--text-3)", fontSize: "11px" }}>
          +{hiddenCount} more stock{hiddenCount !== 1 ? "s" : ""}
        </p>
      )}
    </div>
  );
}

function TrendRow({ ticker, perf, loading }: { ticker: string; perf?: TickerPerformance; loading: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs font-mono whitespace-nowrap" style={{ minHeight: "20px" }}>
      <Link
        href={`/ticker/${ticker.replace(/^X:(.+)USD$/, "$1")}`}
        onClick={e => e.stopPropagation()}
        className="font-semibold hover:underline"
        style={{ color: "var(--text)", minWidth: "56px" }}
      >
        {ticker}
      </Link>
      {loading ? (
        <span className="h-3 w-32 rounded animate-pulse" style={{ background: "rgba(255,255,255,0.06)" }} />
      ) : !perf || perf.pubPrice === null || perf.priceCurrent === null || perf.pctCurrent === null ? (
        <span className="font-sans" style={{ color: "var(--text-3)" }}>No price data</span>
      ) : (
        <Trend ticker={ticker} from={perf.pubPrice} to={perf.priceCurrent} pct={perf.pctCurrent} />
      )}
    </div>
  );
}

function Trend({ ticker, from, to, pct }: { ticker: string; from: number; to: number; pct: number }) {
  const rounded = Number(pct.toFixed(1));
  // Bearish site: a falling price supports the thesis, so down is green
  const color = rounded < 0 ? "#34d399" : rounded > 0 ? "#f43f5e" : "var(--text-2)";
  const arrow = rounded < 0 ? "▼" : rounded > 0 ? "▲" : "";
  const move = rounded < 0 ? "fell" : rounded > 0 ? "rose" : "is unchanged";
  const amount = rounded === 0 ? "" : ` ${Math.abs(rounded).toFixed(1)}%`;

  return (
    <span
      className="inline-flex items-center gap-2"
      title={`${ticker} ${move}${amount} since the article: ${formatPrice(from)} then, ${formatPrice(to)} now`}
    >
      <span className="font-semibold" style={{ color, minWidth: "64px" }}>
        {arrow && <span style={{ fontSize: "9px", marginRight: "4px" }}>{arrow}</span>}
        {rounded > 0 ? "+" : ""}{rounded === 0 ? "0.0" : rounded.toFixed(1)}%
      </span>
      <span style={{ color: "var(--text-3)" }}>{formatPrice(from)} →</span>
      <span style={{ color: "var(--text-2)" }}>{formatPrice(to)}</span>
    </span>
  );
}

function formatPrice(price: number): string {
  return `$${price.toFixed(price < 0.1 ? 4 : 2)}`;
}
