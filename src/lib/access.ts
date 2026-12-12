import { createHash } from "crypto";
import prisma from "@/lib/prisma";
import { excerpt } from "@/lib/html-text";
import type { EventFeedItem, OpportunityItem } from "@/types";

/**
 * Server-side paywall. Anything withheld here never reaches the browser, so
 * API routes must apply it before returning thesis text.
 */

/** How many cards at the top of each list non-Pro viewers can read. */
export const FREE_CARD_LIMIT = 3;
const PREVIEW_LENGTH = 280;

/** Reads the tier from the database: the one in the session is only set at sign-in. */
export async function isProUser(userId: string | undefined | null): Promise<boolean> {
  if (!userId) return false;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tier: true } });
  return user?.tier === "PRO";
}

/** Parse ?offset=, so a negative or invalid value can't shift cards into the free slots. */
export function parseOffset(value: string | null): number {
  return Math.max(0, parseInt(value || "0", 10) || 0);
}

/** Stable (so lists can de-duplicate) but can't be used to open the thesis. */
function lockedId(id: string): string {
  return `locked-${createHash("sha256").update(id).digest("hex").slice(0, 16)}`;
}

/** Free viewers see a short preview on cards, not the full thesis. */
export function thesisPreview(text: string, isPro: boolean): string {
  return isPro ? text : excerpt(text, PREVIEW_LENGTH);
}

export function gateOpportunities<T extends OpportunityItem>(items: T[], isPro: boolean, offset = 0): T[] {
  if (isPro) return items;
  return items.map((item, i) => {
    if (offset + i < FREE_CARD_LIMIT) {
      return { ...item, bearThesis: thesisPreview(item.bearThesis, false) };
    }
    return {
      ...item,
      id: lockedId(item.id),
      locked: true,
      bearThesis: "",
      affectedTickers: [],
      catalystDate: null,
      commentCount: 0,
      voteScore: 0,
      userVote: 0,
      event: { ...item.event, id: "", headline: "", summary: null, articleUrl: null },
    };
  });
}

export function gateEvents(items: EventFeedItem[], isPro: boolean, offset = 0): EventFeedItem[] {
  if (isPro) return items;
  return items.map((item, i) => {
    if (offset + i < FREE_CARD_LIMIT) {
      return item.analysis
        ? { ...item, analysis: { ...item.analysis, bearThesis: thesisPreview(item.analysis.bearThesis, false) } }
        : item;
    }
    return {
      ...item,
      id: lockedId(item.id),
      locked: true,
      headline: "",
      summary: null,
      tickers: [],
      articleUrl: null,
      analysis: null,
    };
  });
}
