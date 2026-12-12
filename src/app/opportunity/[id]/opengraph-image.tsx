import { excerpt } from "@/lib/html-text";
import { getThesisSummary } from "@/lib/seo-data";
import { SHARE_IMAGE_SIZE, shareImage } from "@/lib/share-image";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";
export const alt = "DeepPuts bear thesis";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const thesis = await getThesisSummary((await params).id);
  if (!thesis) return new Response("Not found", { status: 404 });
  const stocks = thesis.tickers.slice(0, 4).join(", ");
  return shareImage({
    eyebrow: stocks ? `Bear thesis: ${stocks}` : "Bear thesis",
    title: excerpt(thesis.headline, 130),
    badge: `Conviction ${thesis.score}/10`,
  });
}
