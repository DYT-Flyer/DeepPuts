import type { PrismaClient } from "@prisma/client";
import pLimit from "p-limit";
import { GeminiError } from "@/lib/gemini/errors";

/** Missed events are only worth analyzing while fresh. This also caps the cost of catching up. */
export const RETRY_WINDOW_MS = 24 * 3_600_000;
const MAX_RETRIES_PER_CYCLE = 100;
/** Give up on an event after this many unusable replies. */
export const MAX_BAD_RESPONSES = 3;
/** Start of SchedulerRun.errorMessage when the AI step failed. */
export const AI_ERROR_PREFIX = "AI analysis failed";
/** SchedulerRun.status when news was collected fine but the AI step failed. */
export const AI_FAILED_STATUS = "ai_failed";

export function parseHistory(json: string | null | undefined): string[] {
  try {
    const list = JSON.parse(json ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Recent events that still have no analysis, newest first. */
export async function findMissedEvents(db: PrismaClient, exclude: Set<string>, now = new Date()): Promise<string[]> {
  const events = await db.canonicalEvent.findMany({
    where: { createdAt: { gte: new Date(now.getTime() - RETRY_WINDOW_MS) }, analysis: null },
    select: { id: true, pipelineRuns: { select: { status: true, retryHistory: true } } },
    orderBy: { createdAt: "desc" },
  });
  return events
    .filter(e => !exclude.has(e.id))
    .filter(e => e.pipelineRuns.every(r => r.status !== "success" && parseHistory(r.retryHistory).length < MAX_BAD_RESPONSES))
    .slice(0, MAX_RETRIES_PER_CYCLE)
    .map(e => e.id);
}

/**
 * Analyzes events a few at a time. Stops at the first error that would affect
 * every request, instead of sending hundreds that are bound to fail.
 */
export async function analyzeAll(
  ids: string[],
  analyze: (id: string) => Promise<unknown>,
): Promise<{ analyzed: number; error: string | null }> {
  const limit = pLimit(3);
  let analyzed = 0;
  let failed = 0;
  let firstError: string | null = null;
  let blocked: string | null = null;

  await Promise.all(ids.map(id => limit(async () => {
    if (blocked) return;
    try {
      if (await analyze(id)) analyzed++;
    } catch (err) {
      failed++;
      const message = (err as Error).message;
      firstError ??= message;
      if (err instanceof GeminiError && err.blocksAll) blocked ??= message;
      console.error(`[scheduler] Analysis failed for ${id}: ${message}`);
    }
  })));

  if (blocked) return { analyzed, error: `${AI_ERROR_PREFIX}: ${blocked}` };
  if (failed) return { analyzed, error: `${AI_ERROR_PREFIX} for ${failed} of ${ids.length} events: ${firstError}` };
  return { analyzed, error: null };
}
