import { countTheses, getCompanyName } from "@/lib/seo-data";
import { SHARE_IMAGE_SIZE, shareImage } from "@/lib/share-image";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";
export const alt = "DeepPuts stock page";

export default async function Image({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase().slice(0, 20);
  const [count, company] = await Promise.all([countTheses(symbol), getCompanyName(symbol)]);
  return shareImage({
    eyebrow: symbol,
    title: `The bear case for ${company ?? symbol}`,
    badge: count > 0 ? `${count} bear ${count === 1 ? "thesis" : "theses"}` : undefined,
  });
}
