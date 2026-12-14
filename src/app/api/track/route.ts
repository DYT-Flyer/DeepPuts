import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { cleanPath, clientIp, dailyVisitorHash, isBotAgent, referrerHost } from "@/lib/traffic";

const ok = () => new NextResponse(null, { status: 204 });

export async function POST(req: Request) {
  // Only count views sent by our own pages, not posts from other sites or scripts
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return ok();

  const body = await req.json().catch(() => null) as { path?: unknown; referrer?: unknown } | null;
  const path = cleanPath(body?.path);
  if (!path) return NextResponse.json({ error: "Invalid path" }, { status: 400 });

  const ip = clientIp(req.headers);
  if (!checkRateLimit(`track:${ip}`, 60, 60_000)) return ok();

  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role === "admin") return ok(); // your own visits

  const userAgent = req.headers.get("user-agent")?.slice(0, 500) || null;
  const isBot = isBotAgent(userAgent);
  const visitorHash = isBot ? null : dailyVisitorHash(ip, userAgent ?? "");

  try {
    // A refresh or a double render within a few seconds is one view
    if (visitorHash) {
      const recent = await prisma.pageView.findFirst({
        where: { visitorHash, path, createdAt: { gte: new Date(Date.now() - 10_000) } },
        select: { id: true },
      });
      if (recent) return ok();
    }
    await prisma.pageView.create({
      data: {
        path,
        userAgent,
        userId: session?.user?.id || null,
        visitorHash,
        isBot,
        referrer: referrerHost(body?.referrer, req.headers.get("host")),
      },
    });
  } catch (error) {
    console.error("[api/track] could not save page view:", error);
  }
  return ok();
}
