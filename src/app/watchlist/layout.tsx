import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Watchlist",
  description: "Follow the stocks you care about.",
  path: "/watchlist",
  index: false,
});

export default function WatchlistLayout({ children }: { children: React.ReactNode }) {
  return children;
}
