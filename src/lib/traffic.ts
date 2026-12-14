import { createHash, randomBytes } from "crypto";

// Keep in step with the backfill in prisma/migrations/20261213000000_traffic_visitors
const BOT_UA = /(bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|python|curl|wget|httpclient|java\/|go-http|node-fetch|axios|facebookexternalhit|embedly|bingpreview|google-inspectiontool|chrome-lighthouse|pagespeed|gtmetrix|semrush|ahrefs|mj12|dotbot|petalbot|yandex|baidu|bytespider|gptbot|claude|perplexity|ccbot|amazonbot|applebot)/i;

export function isBotAgent(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}

/** "/opportunity/abc" from "/opportunity/abc?x=1#y"; null for anything that isn't a public page address. */
export function cleanPath(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return null;
  const p = path.split(/[?#]/)[0];
  if (p.length > 200 || p.startsWith("/api") || p.startsWith("/admin")) return null;
  return p;
}

/** "google.com" from "https://www.google.com/search?q=…"; null for our own site, junk, or nothing. */
export function referrerHost(referrer: unknown, ownHost: string | null): string | null {
  if (typeof referrer !== "string" || !referrer) return null;
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
    if (!host || host.length > 100) return null;
    if (ownHost && host === ownHost.replace(/^www\./, "").split(":")[0].toLowerCase()) return null;
    return host;
  } catch {
    return null;
  }
}

// Without AUTH_SECRET, visitors are still counted but the codes change when the server restarts
const SALT = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || randomBytes(32).toString("hex");

/**
 * The same visitor gets the same code all day (UTC) and a new one the next day.
 * The address and browser aren't stored, and the code can't be turned back into
 * them or linked across days, so no cookie is needed.
 */
export function dailyVisitorHash(ip: string, userAgent: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return createHash("sha256").update(`${SALT}|${day}|${ip}|${userAgent}`).digest("hex").slice(0, 32);
}

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0].trim() || headers.get("x-real-ip") || "unknown";
}
