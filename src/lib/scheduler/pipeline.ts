import prisma from "@/lib/prisma";
import pLimit from "p-limit";
import { fetchStockNews, fetchCryptoNews } from "@/lib/yahoo/news";
import { detectAnomalies } from "@/lib/yahoo/aggregates";
import { fetchRecent8KFilings } from "@/lib/sec/edgar";
import { fetchCnbcNews } from "@/lib/cnbc/rss";
import { fetchWsjNews } from "@/lib/wsj/rss";
import { fetchSeekingAlphaNews, fetchMarketWatchNews, fetchBenzingaNews } from "@/lib/rss/index";
import { updatePerformance } from "@/lib/performance/update";
import { IngestionService } from "@/domain/ingestion/service";
import { DeduplicationService } from "@/domain/resolution/service";
import { AnalysisOrchestrator } from "@/domain/analysis/pipeline";
import { AI_FAILED_STATUS, analyzeAll, findMissedEvents } from "@/domain/analysis/queue";
import type { PrismaClient } from "@prisma/client";

/** A run still marked "running" after this long was cut off, e.g. by a restart. */
const STALE_RUN_MS = 20 * 60_000;

/** The worker and the admin page run in separate processes, so this is checked in the database. */
export async function isCycleRunning(db: PrismaClient = prisma): Promise<boolean> {
  const running = await db.schedulerRun.findFirst({
    where: { status: "running", startedAt: { gte: new Date(Date.now() - STALE_RUN_MS) } },
    select: { id: true },
  });
  return running !== null;
}

export interface CycleOptions {
  /** Check the news sources without saving or analyzing anything. */
  dryRun?: boolean;
  triggeredBy?: "cron" | "manual";
}

export async function runRefreshCycle(
  db: PrismaClient = prisma,
  { dryRun = false, triggeredBy = "cron" }: CycleOptions = {},
): Promise<void> {
  // Two runs at once would pay for the same analyses twice
  if (await isCycleRunning(db)) {
    console.warn("[scheduler] Another run is in progress. Skipping this one.");
    return;
  }
  console.log(`[scheduler] Starting ${dryRun ? "dry run" : "refresh cycle"} at ${new Date().toISOString()}`);

  const run = await db.schedulerRun.create({
    data: { status: "running", jobType: dryRun ? "dry_run" : "full", triggeredBy },
  });

  let eventsFound = 0;
  let eventsAnalyzed = 0;
  const errors: string[] = [];

  try {
    // Get last successful run time for delta fetching
    const lastSuccess = await db.schedulerRun.findFirst({
      where: { status: { in: ["success", AI_FAILED_STATUS] }, jobType: { not: "dry_run" }, id: { not: run.id } },
      orderBy: { startedAt: "desc" },
    });

    const sinceUtc = lastSuccess?.startedAt?.toISOString();
    console.log(`[scheduler] Fetching news since: ${sinceUtc || "beginning"}`);

    // --- Detect Anomalies First ---
    let priceAnomalies: any[] = [];
    try {
      priceAnomalies = await detectAnomalies();
    } catch (e: any) {
      errors.push(`Anomalies: ${e.message}`);
    }

    // --- Fetch news & filings ---
    const [stockNews, cryptoNews, secFilingsRes, cnbcNewsRes, wsjNewsRes, seekingAlphaRes, marketWatchRes, benzingaRes] = await Promise.allSettled([
      fetchStockNews(sinceUtc).catch((e) => { errors.push(`Stock news: ${e.message}`); return []; }),
      fetchCryptoNews(sinceUtc).catch((e) => { errors.push(`Crypto news: ${e.message}`); return []; }),
      fetchRecent8KFilings().catch((e) => { errors.push(`SEC filings: ${e.message}`); return []; }),
      fetchCnbcNews().catch((e) => { errors.push(`CNBC news: ${e.message}`); return []; }),
      fetchWsjNews().catch((e) => { errors.push(`WSJ news: ${e.message}`); return []; }),
      fetchSeekingAlphaNews().catch((e) => { errors.push(`Seeking Alpha news: ${e.message}`); return []; }),
      fetchMarketWatchNews().catch((e) => { errors.push(`MarketWatch news: ${e.message}`); return []; }),
      fetchBenzingaNews().catch((e) => { errors.push(`Benzinga news: ${e.message}`); return []; }),
    ]);

    const stockArticles = stockNews.status === "fulfilled" ? stockNews.value : [];
    const cryptoArticles = cryptoNews.status === "fulfilled" ? cryptoNews.value : [];
    const secFilings = secFilingsRes.status === "fulfilled" ? secFilingsRes.value : [];
    const cnbcArticles = cnbcNewsRes.status === "fulfilled" ? cnbcNewsRes.value : [];
    const wsjArticles = wsjNewsRes.status === "fulfilled" ? wsjNewsRes.value : [];
    const seekingAlphaArticles = seekingAlphaRes.status === "fulfilled" ? seekingAlphaRes.value : [];
    const marketWatchArticles = marketWatchRes.status === "fulfilled" ? marketWatchRes.value : [];
    const benzingaArticles = benzingaRes.status === "fulfilled" ? benzingaRes.value : [];

    console.log(`[scheduler] Fetched ${stockArticles.length} stock, ${cryptoArticles.length} crypto, ${priceAnomalies.length} anomalies, ${secFilings.length} SEC, ${cnbcArticles.length} CNBC, ${wsjArticles.length} WSJ, ${seekingAlphaArticles.length} SA, ${marketWatchArticles.length} MW, ${benzingaArticles.length} Benzinga`);

    if (dryRun) {
      await db.schedulerRun.update({
        where: { id: run.id },
        data: {
          status: errors.length > 0 ? "partial" : "success",
          finishedAt: new Date(),
          eventsFound: stockArticles.length + cryptoArticles.length + priceAnomalies.length + secFilings.length
            + cnbcArticles.length + wsjArticles.length + seekingAlphaArticles.length + marketWatchArticles.length + benzingaArticles.length,
          errorMessage: errors.length > 0 ? errors.slice(0, 5).join("\n") : null,
        },
      });
      return;
    }

    const ingestionService = new IngestionService(db);
    const deduplicationService = new DeduplicationService(db);
    const ingestionRunId = await ingestionService.startRun("polygon");

    // --- Store raw events ---
    const canonicalEventIdsToAnalyze = new Set<string>();
    
    // Concurrency limits
    const limitIngest = pLimit(10);
    const ingestTasks: (() => Promise<void>)[] = [];

    // Helper to queue ingest tasks
    const pushIngestTask = (payload: any, logPrefix: string, idLabel: string) => {
      ingestTasks.push(async () => {
        try {
          const ingested = await ingestionService.ingestEvent(payload, ingestionRunId);

          if (ingested.status === "duplicate") {
            console.log(`   ↳ Duplicate event (skipping) [${idLabel}]`);
            return;
          } else if (ingested.status === "quarantined") {
            console.log(`   ↳ Quarantined payload: ${ingested.quarantineReason} [${idLabel}]`);
            return;
          }

          const canonical = await deduplicationService.resolveCanonicalEvent(ingested.id);
          const matchLabel = canonical.isNewCanonical ? "NEW Canonical Event" : `Merged into Canonical Cluster ${canonical.canonicalEventId}`;
          console.log(`   ↳ ${matchLabel} (Members: ${canonical.totalMembers}, Match: ${canonical.matchType}) [${idLabel}]`);

          if (canonical.isNewCanonical) {
            canonicalEventIdsToAnalyze.add(canonical.canonicalEventId);
          }
          eventsFound++;
        } catch (err) {
          errors.push(`Store ${logPrefix} event: ${(err as Error).message}`);
        }
      });
    };

    // Stock news
    for (const article of stockArticles) {
      const tickerList = article.tickers.length ? ` [${article.tickers.join(", ")}]` : "";
      console.log(`[scheduler] Queuing Article (Stock)${tickerList}: "${article.title}"`);
      pushIngestTask({
        provider: "polygon",
        source: "polygon_news",
        assetClass: "stock",
        externalId: article.id,
        tickers: article.tickers,
        headline: article.title,
        summary: article.description,
        publishedAt: new Date(article.published_utc),
        rawJson: JSON.stringify(article),
      }, "stock", article.id);
    }

    // Crypto news
    for (const article of cryptoArticles) {
      const tickerList = article.tickers.length ? ` [${article.tickers.join(", ")}]` : "";
      console.log(`[scheduler] Queuing Article (Crypto)${tickerList}: "${article.title}"`);
      pushIngestTask({
        provider: "polygon",
        source: "polygon_news",
        assetClass: "crypto",
        externalId: article.id,
        tickers: article.tickers,
        headline: article.title,
        summary: article.description,
        publishedAt: new Date(article.published_utc),
        rawJson: JSON.stringify(article),
      }, "crypto", article.id);
    }

    // SEC 8-K filings
    for (const filing of secFilings) {
      console.log(`[scheduler] Queuing SEC Filing: "${filing.companyName}" (${filing.ticker || filing.cik})`);
      pushIngestTask({
        provider: "sec",
        source: "sec_edgar",
        assetClass: "stock",
        externalId: filing.id,
        tickers: filing.ticker ? [filing.ticker] : [],
        headline: `SEC 8-K Filing: ${filing.companyName}`,
        summary: filing.summary,
        publishedAt: new Date(filing.updatedAt),
        rawJson: JSON.stringify(filing),
      }, "SEC", filing.id);
    }

    // CNBC Articles
    for (const article of cnbcArticles) {
      console.log(`[scheduler] Queuing CNBC Article: "${article.title}"`);
      pushIngestTask({
        provider: "cnbc",
        source: "cnbc_rss",
        assetClass: "stock",
        externalId: article.id,
        tickers: [],
        headline: article.title,
        summary: article.summary,
        publishedAt: new Date(article.publishedAt),
        rawJson: JSON.stringify(article),
      }, "CNBC", article.id);
    }

    // WSJ Articles
    for (const article of wsjArticles) {
      console.log(`[scheduler] Queuing WSJ Article: "${article.title}"`);
      pushIngestTask({
        provider: "wsj",
        source: "wsj_rss",
        assetClass: "stock",
        externalId: article.id,
        tickers: [],
        headline: article.title,
        summary: article.summary,
        publishedAt: new Date(article.publishedAt),
        rawJson: JSON.stringify(article),
      }, "WSJ", article.id);
    }

    // Seeking Alpha Articles
    for (const article of seekingAlphaArticles) {
      console.log(`[scheduler] Queuing Seeking Alpha Article: "${article.title}"`);
      pushIngestTask({
        provider: "seeking_alpha",
        source: "seeking_alpha_rss",
        assetClass: "stock",
        externalId: article.id,
        tickers: [],
        headline: article.title,
        summary: article.summary,
        publishedAt: new Date(article.publishedAt),
        rawJson: JSON.stringify(article),
      }, "SeekingAlpha", article.id);
    }

    // MarketWatch Articles
    for (const article of marketWatchArticles) {
      console.log(`[scheduler] Queuing MarketWatch Article: "${article.title}"`);
      pushIngestTask({
        provider: "marketwatch",
        source: "marketwatch_rss",
        assetClass: "stock",
        externalId: article.id,
        tickers: [],
        headline: article.title,
        summary: article.summary,
        publishedAt: new Date(article.publishedAt),
        rawJson: JSON.stringify(article),
      }, "MarketWatch", article.id);
    }

    // Benzinga Articles
    for (const article of benzingaArticles) {
      console.log(`[scheduler] Queuing Benzinga Article: "${article.title}"`);
      pushIngestTask({
        provider: "benzinga",
        source: "benzinga_rss",
        assetClass: "stock",
        externalId: article.id,
        tickers: [],
        headline: article.title,
        summary: article.summary,
        publishedAt: new Date(article.publishedAt),
        rawJson: JSON.stringify(article),
      }, "Benzinga", article.id);
    }

    // Price anomalies as events
    for (const anomaly of priceAnomalies) {
      const headline = `${anomaly.symbol} dropped ${Math.abs(anomaly.pctChange).toFixed(1)}% with ${anomaly.volumeMultiple.toFixed(1)}x average volume`;
      console.log(`[scheduler] Queuing Anomaly (${anomaly.symbol}): "${headline}"`);
      const externalId = `anomaly-${anomaly.symbol}-${anomaly.date.split("T")[0]}`;
      pushIngestTask({
        provider: "polygon",
        source: "polygon_anomaly",
        assetClass: anomaly.assetClass,
        externalId,
        tickers: [anomaly.symbol.replace("/USD", "")],
        headline,
        summary: `Price anomaly detected: ${anomaly.symbol} experienced an unusual ${anomaly.pctChange.toFixed(1)}% price move with volume ${anomaly.volumeMultiple.toFixed(1)}x above the 30-day average. Current price: $${anomaly.currentPrice.toFixed(2)}.`,
        publishedAt: new Date(anomaly.date),
        rawJson: JSON.stringify(anomaly),
      }, "anomaly", externalId);
    }

    // Execute all ingest tasks concurrently with a limit of 10
    await Promise.all(ingestTasks.map(t => limitIngest(t)));

    await ingestionService.finishRun(ingestionRunId, errors.length > 0 ? "partial" : "success");

    console.log(`[scheduler] Stored ${eventsFound} events, now analyzing ${canonicalEventIdsToAnalyze.size} new canonical events...`);

    const analysisOrchestrator = new AnalysisOrchestrator(db);

    // --- Analyze new events, plus recent ones missed while the AI was unavailable ---
    const missed = await findMissedEvents(db, canonicalEventIdsToAnalyze);
    if (missed.length > 0) console.log(`[scheduler] Retrying ${missed.length} recent events without an analysis`);
    const analysis = await analyzeAll(
      [...canonicalEventIdsToAnalyze, ...missed],
      id => analysisOrchestrator.analyzeCanonicalEvent(id),
    );
    eventsAnalyzed = analysis.analyzed;

    const status = errors.length > 0 ? "partial" : analysis.error ? AI_FAILED_STATUS : "success";
    if (analysis.error) errors.unshift(analysis.error);
    await db.schedulerRun.update({
      where: { id: run.id },
      data: {
        status,
        finishedAt: new Date(),
        eventsFound,
        eventsAnalyzed,
        claudeCost: null,
        errorMessage: errors.length > 0 ? errors.slice(0, 5).join("\n") : null,
      },
    });

    console.log(`[scheduler] Cycle complete: ${eventsFound} found, ${eventsAnalyzed} analyzed, status: ${status}`);

    // Fire-and-forget: send high-conviction email alerts
    if (eventsAnalyzed > 0 && process.env.CRON_SECRET) {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      fetch(`${appUrl}/api/alerts`, {
        method: "POST",
        headers: { "x-cron-secret": process.env.CRON_SECRET },
      }).catch(err => console.error("[scheduler] Alert dispatch failed:", err));
    }

    // Track record prices. A failure here must not mark the news cycle as failed
    try {
      const saved = await updatePerformance(db);
      if (saved > 0) console.log(`[scheduler] Saved ${saved} track record prices`);
    } catch (err) {
      console.error("[scheduler] Track record update failed:", err);
    }
  } catch (err) {
    console.error("[scheduler] Fatal error:", err);
    await db.schedulerRun.update({
      where: { id: run.id },
      data: {
        status: "error",
        finishedAt: new Date(),
        eventsFound,
        eventsAnalyzed,
        errorMessage: (err as Error).message,
      },
    });
  }
}
