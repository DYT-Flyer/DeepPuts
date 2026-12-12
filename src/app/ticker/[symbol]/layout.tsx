import type { Metadata } from "next";
import { countTheses, getCompanyName } from "@/lib/seo-data";
import { pageMetadata } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }): Promise<Metadata> {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase().slice(0, 20);
  const [count, company] = await Promise.all([countTheses(symbol), getCompanyName(symbol)]);
  const name = company ? `${company} (${symbol})` : symbol;
  return pageMetadata({
    title: `${name} bear case and short thesis`,
    description: count > 0
      ? `The bear case for ${name}: ${count} AI-scored bear ${count === 1 ? "thesis" : "theses"} from news and SEC filings, with conviction scores and price moves.`
      : `No bear theses on ${name} yet. Add it to your watchlist to follow it.`,
    path: `/ticker/${encodeURIComponent(symbol)}`,
    index: count > 0, // any address works here, so keep empty ones out of search results
  });
}

export default function TickerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
