import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isCycleRunning, runRefreshCycle } from "@/lib/scheduler/pipeline";
import { AI_ERROR_PREFIX, RETRY_WINDOW_MS } from "@/domain/analysis/queue";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id || (session.user as any).role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    runs,
    totalEvents,
    totalAnalyzed,
    highConviction,
    events24h,
    analyzed24h,
    highConviction24h,
    signalBreakdown,
    assetBreakdown,
    lastAnalysis,
    waiting,
  ] = await Promise.all([
    prisma.schedulerRun.findMany({ orderBy: { startedAt: "desc" }, take: 20 }),
    prisma.rawEvent.count(),
    prisma.analysis.count(),
    prisma.analysis.count({ where: { convictionScore: { gte: 7 } } }),
    prisma.rawEvent.count({ where: { publishedAt: { gte: since24h } } }),
    prisma.analysis.count({ where: { createdAt: { gte: since24h } } }),
    prisma.analysis.count({ where: { createdAt: { gte: since24h }, convictionScore: { gte: 7 } } }),
    prisma.analysis.groupBy({
      by: ["signalType"],
      _count: { signalType: true },
      orderBy: { _count: { signalType: "desc" } },
      take: 6,
    }),
    prisma.rawEvent.groupBy({
      by: ["assetClass"],
      _count: { assetClass: true },
    }),
    prisma.analysis.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.canonicalEvent.count({
      where: { createdAt: { gte: new Date(Date.now() - RETRY_WINDOW_MS) }, analysis: null },
    }),
  ]);

  const lastFinished = runs.find(r => r.finishedAt && r.jobType !== "dry_run");
  const aiError = lastFinished?.errorMessage?.startsWith(AI_ERROR_PREFIX) ? lastFinished.errorMessage.split("\n")[0] : null;

  return NextResponse.json({
    aiProblem: aiError
      ? { message: aiError, lastThesisAt: lastAnalysis?.createdAt.toISOString() ?? null, waiting }
      : null,
    runs: runs.map(r => ({
      id: r.id,
      status: r.status,
      dryRun: r.jobType === "dry_run",
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      eventsFound: r.eventsFound,
      eventsAnalyzed: r.eventsAnalyzed,
      errorMessage: r.errorMessage,
      durationSec: r.finishedAt
        ? Math.round((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000)
        : null,
      claudeCost: r.claudeCost ?? null,
    })),
    stats: { 
      totalEvents, 
      totalAnalyzed, 
      pendingAnalysis: totalEvents - totalAnalyzed,
      highConviction,
      events24h,
      analyzed24h,
      highConviction24h
    },
    signalBreakdown: signalBreakdown.map((s) => ({
      type: s.signalType,
      count: s._count.signalType,
    })),
    assetBreakdown: assetBreakdown.map((a) => ({
      assetClass: a.assetClass,
      count: a._count.assetClass,
    })),
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || (session.user as any).role !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({})) as { dryRun?: boolean };
  const dryRun = body.dryRun === true;

  if (await isCycleRunning()) {
    return NextResponse.json({ error: "An update is already running. Try again in a few minutes." }, { status: 409 });
  }
  // Not awaited: a full run can take minutes. Its result appears in the run history.
  runRefreshCycle(prisma, { dryRun, triggeredBy: "manual" }).catch(console.error);
  return NextResponse.json({ ok: true, dryRun });
}
