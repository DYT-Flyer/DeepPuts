ALTER TABLE "PageView" ADD COLUMN "visitorHash" TEXT,
ADD COLUMN "isBot" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "referrer" TEXT;

-- Mark bot views already recorded (same rule as src/lib/traffic.ts)
UPDATE "PageView" SET "isBot" = true
WHERE "userAgent" IS NULL
   OR "userAgent" ~* '(bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|python|curl|wget|httpclient|java/|go-http|node-fetch|axios|facebookexternalhit|embedly|bingpreview|google-inspectiontool|chrome-lighthouse|pagespeed|gtmetrix|semrush|ahrefs|mj12|dotbot|petalbot|yandex|baidu|bytespider|gptbot|claude|perplexity|ccbot|amazonbot|applebot)';

CREATE INDEX "PageView_isBot_createdAt_idx" ON "PageView"("isBot", "createdAt");
