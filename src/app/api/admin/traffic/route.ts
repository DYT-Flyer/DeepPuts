import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function GET() {
  const session = await auth();

  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Ensure user is admin
  const currentUser = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { role: true },
  });

  if (currentUser?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    return NextResponse.json(await trafficReport(new Date()));
  } catch (error) {
    console.error("[api/admin/traffic] Error fetching traffic:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const DAYS = 30;
const n = (v: bigint | number | null) => Number(v ?? 0);

/** People only: bot views are counted separately and your own (admin) visits aren't saved at all. */
async function trafficReport(now: Date) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const since = new Date(today.getTime() - (DAYS - 1) * 86_400_000);
  const sinceUtc = since.toISOString().slice(0, 19); // as plain UTC text, so the database's zone can't shift it

  const [daily, pages, referrers, totals, firstCounted] = await Promise.all([
    prisma.$queryRaw<Array<{ day: string; views: bigint; visitors: bigint }>>`
      -- createdAt is stored in UTC without a zone, so this is the UTC day whatever the database's own zone
      SELECT to_char("createdAt", 'YYYY-MM-DD') AS day,
             COUNT(*) AS views, COUNT(DISTINCT "visitorHash") AS visitors
      FROM "PageView" WHERE "isBot" = false AND "createdAt" >= ${sinceUtc}::timestamp
      GROUP BY 1`,
    prisma.$queryRaw<Array<{ path: string; views: bigint; visitors: bigint }>>`
      SELECT path, COUNT(*) AS views, COUNT(DISTINCT "visitorHash") AS visitors
      FROM "PageView" WHERE "isBot" = false AND "createdAt" >= ${sinceUtc}::timestamp
      GROUP BY path ORDER BY views DESC LIMIT 10`,
    prisma.$queryRaw<Array<{ host: string; visitors: bigint }>>`
      SELECT referrer AS host, COUNT(DISTINCT "visitorHash") AS visitors
      FROM "PageView" WHERE "isBot" = false AND referrer IS NOT NULL AND "createdAt" >= ${sinceUtc}::timestamp
      GROUP BY referrer ORDER BY visitors DESC LIMIT 8`,
    prisma.$queryRaw<Array<{ members: bigint; bot_views: bigint; all_views: bigint }>>`
      SELECT COUNT(DISTINCT "userId") FILTER (WHERE "isBot" = false AND "createdAt" >= ${sinceUtc}::timestamp) AS members,
             COUNT(*) FILTER (WHERE "isBot" = true AND "createdAt" >= ${sinceUtc}::timestamp) AS bot_views,
             COUNT(*) FILTER (WHERE "isBot" = false) AS all_views
      FROM "PageView"`,
    prisma.pageView.findFirst({ where: { visitorHash: { not: null } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);

  const byDay = new Map(daily.map(d => [d.day, d]));
  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const d = byDay.get(date);
    return { date, views: n(d?.views ?? 0), visitors: n(d?.visitors ?? 0) };
  });
  const last = (k: number) => days.slice(-k);
  const sum = (list: typeof days, key: "views" | "visitors") => list.reduce((t, d) => t + d[key], 0);

  return {
    stats: {
      visitorsToday: last(1)[0].visitors,
      visitors7d: sum(last(7), "visitors"),   // daily visitors added up: someone back on 3 days counts 3 times
      visitors30d: sum(days, "visitors"),
      views30d: sum(days, "views"),
      members30d: n(totals[0]?.members ?? 0),
      botViews30d: n(totals[0]?.bot_views ?? 0),
      allTimeViews: n(totals[0]?.all_views ?? 0),
    },
    visitorsSince: firstCounted?.createdAt.toISOString() ?? null,
    days,
    topPages: pages.map(p => ({ path: p.path, views: n(p.views), visitors: n(p.visitors) })),
    referrers: referrers.map(r => ({ host: r.host, visitors: n(r.visitors) })),
  };
}
