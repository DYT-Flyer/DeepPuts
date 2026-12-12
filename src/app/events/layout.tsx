import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Market event feed",
  description: "Earnings misses, SEC filings and market news as they happen, scanned for bearish signals.",
  path: "/events",
});

export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
