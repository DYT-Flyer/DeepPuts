import type { Metadata } from "next";
import { findSector } from "@/lib/sectors";
import { pageMetadata } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const raw = decodeURIComponent((await params).name).slice(0, 40);
  const sector = findSector(raw);
  const label = sector ?? raw;
  return pageMetadata({
    title: `${label} stocks to short: bear theses`,
    description: `AI-scored bear theses on ${label} stocks, from news and SEC filings, ranked by conviction.`,
    path: `/sector/${encodeURIComponent(label.toLowerCase())}`,
    index: sector !== null,
  });
}

export default function SectorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
