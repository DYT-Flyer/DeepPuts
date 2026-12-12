import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Bear theses ranked by conviction",
  description: "Browse AI-scored bear theses on stocks and crypto. Filter by sector, signal and conviction score.",
  path: "/opportunities",
});

export default function OpportunitiesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
