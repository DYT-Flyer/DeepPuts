import { decodeHtmlEntities } from "@/lib/html-text";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { gateEvents, isProUser, parseOffset } from "@/lib/access";
import type { EventFeedItem, SignalType } from "@/types";

export async function GET(req: NextRequest) {
  const session = await auth();

  const { searchParams } = req.nextUrl;
  const limit = parseInt(searchParams.get("limit") || "50", 10);
  const offset = parseOffset(searchParams.get("offset"));
  const assetClass = searchParams.get("assetClass");
  // 1 (or nothing) shows every event, scored or not; higher shows only events scored at least that
  const minScore = Math.min(10, Math.max(1, parseInt(searchParams.get("minScore") || "1", 10) || 1));

  const events = await prisma.rawEvent.findMany({
    where: {
      ...(assetClass ? { assetClass } : {}),
      ...(minScore > 1 ? { canonicalEvent: { analysis: { convictionScore: { gte: minScore } } } } : {}),
    },
    include: { canonicalEvent: { include: { analysis: true } } },
    orderBy: { publishedAt: "desc" },
    take: Math.min(limit, 100),
    skip: offset,
  });

  const analysisIds = events.flatMap((e) => (e.canonicalEvent?.analysis ? [e.canonicalEvent?.analysis.id] : []));
  const [voteSums, userVotes] = await Promise.all([
    analysisIds.length
      ? prisma.vote.groupBy({ by: ["analysisId"], where: { analysisId: { in: analysisIds } }, _sum: { value: true } })
      : Promise.resolve([]),
    session?.user?.id && analysisIds.length
      ? prisma.vote.findMany({ where: { userId: session.user.id, analysisId: { in: analysisIds } }, select: { analysisId: true, value: true } })
      : Promise.resolve([]),
  ]);
  const voteMap = new Map((voteSums as Array<{ analysisId: string; _sum: { value: number | null } }>).map((v) => [v.analysisId, v._sum.value ?? 0]));
  const userVoteMap = new Map((userVotes as Array<{ analysisId: string; value: number }>).map((v) => [v.analysisId, v.value as 1 | -1]));

  const items: EventFeedItem[] = events.map((e) => ({
    id: e.id,
    headline: decodeHtmlEntities(e.headline),
    summary: e.summary,
    publishedAt: e.publishedAt.toISOString(),
    assetClass: e.assetClass as "stock" | "crypto",
    tickers: JSON.parse(e.tickers) as string[],
    articleUrl: (() => {
      const parsed = JSON.parse(e.rawJson) as { article_url?: string; link?: string; url?: string };
      return parsed.article_url || parsed.link || parsed.url || null;
    })(),
    analysis: e.canonicalEvent?.analysis
      ? {
          id: e.canonicalEvent?.analysis.id,
          convictionScore: e.canonicalEvent?.analysis.convictionScore,
          signalType: e.canonicalEvent?.analysis.signalType as SignalType,
          bearThesis: e.canonicalEvent?.analysis.bearThesis,
          affectedTickers: JSON.parse(e.canonicalEvent?.analysis.affectedTickers) as string[],
          voteScore: voteMap.get(e.canonicalEvent?.analysis.id) ?? 0,
          userVote: (userVoteMap.get(e.canonicalEvent?.analysis.id) ?? 0) as 1 | -1 | 0,
        }
      : null,
  }));

  return NextResponse.json(gateEvents(items, await isProUser(session?.user?.id), offset));
}
